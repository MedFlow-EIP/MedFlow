"""Offres et abonnement (F47, F48)."""
import hmac
import logging
from datetime import datetime, timedelta, timezone

from flask import Blueprint, current_app, g, jsonify, request

from middleware.ai_quota import daily_limit
from middleware.auth import _UID_PATTERN, require_auth
from routes.errors import internal_error
from services.subscriptions import current_plan, refresh_subscription

logger = logging.getLogger(__name__)

subscription_bp = Blueprint("subscription", __name__)

SYNC_PER_MINUTE = 10
DEMO_DAYS = 7


def _status(uid: str) -> dict:
    plan = current_plan(uid)
    subscription = current_app.db.get_subscription(uid) if plan != "free" else None
    return {
        "plan": plan,
        "demo": current_app.config["DEMO_PURCHASES"],
        "expires_at": subscription["expires_at"] if subscription else None,
        "store": subscription["store"] if subscription else None,
        # Plafonds sur 24 h de chaque offre, pour que l'écran des offres dise vrai.
        "limits": {
            name: {kind: daily_limit(kind, current_app.config, name) for kind in ("chat", "process", "case")}
            for name in ("free", "premium", "university")
        },
    }


@subscription_bp.route("/api/subscription", methods=["GET"])
@require_auth
def get_subscription():
    """Offre de l'utilisateur et plafonds de chaque offre."""
    try:
        return jsonify(_status(g.uid))
    except Exception:
        logger.exception("Erreur lecture abonnement")
        return internal_error("Erreur interne")


@subscription_bp.route("/api/subscription/sync", methods=["POST"])
@require_auth
def sync_subscription():
    """Après un achat ou une restauration : relit l'abonnement auprès de RevenueCat."""
    if not current_app.config["REVENUECAT_SECRET_KEY"]:
        return jsonify({"error": "Les achats ne sont pas encore disponibles."}), 503
    if current_app.db.hit_rate_limit(g.uid, "subscription_sync", 60, SYNC_PER_MINUTE):
        return jsonify({"error": "Trop de tentatives. Réessaie dans une minute."}), 429
    try:
        refresh_subscription(g.uid)
        return jsonify(_status(g.uid))
    except Exception:
        logger.exception("Synchronisation abonnement impossible uid=%s", g.uid)
        return jsonify({"error": "Vérification de l'achat impossible. Réessaie dans un instant."}), 502


@subscription_bp.route("/api/subscription/demo", methods=["POST"])
@require_auth
def demo_purchase():
    """Démonstration sans paiement. Body: {"plan": "premium" | "free"}."""
    if not current_app.config["DEMO_PURCHASES"]:
        return jsonify({"error": "Not found"}), 404
    plan = (request.get_json(silent=True) or {}).get("plan")
    if plan not in ("premium", "free"):
        return jsonify({"error": "Offre inconnue"}), 400
    try:
        current = current_app.db.get_subscription(g.uid)
        # La démo ne doit jamais écraser ou effacer un abonnement réellement payé.
        if current and current["store"] != "demo" and current_plan(g.uid) != "free":
            return jsonify({"error": "Tu as déjà un abonnement."}), 409
        expires_at = (datetime.now(timezone.utc) + timedelta(days=DEMO_DAYS)).isoformat()
        current_app.db.set_subscription(
            g.uid, None if plan == "free" else {"plan": plan, "expires_at": expires_at, "store": "demo"}
        )
        return jsonify(_status(g.uid))
    except Exception:
        logger.exception("Erreur achat de démonstration")
        return internal_error("Erreur interne")


@subscription_bp.route("/api/webhooks/revenuecat", methods=["POST"])
def revenuecat_webhook():
    """Webhook RevenueCat (achat, renouvellement, expiration, transfert)."""
    expected = current_app.config["REVENUECAT_WEBHOOK_AUTH"]
    if not expected or not current_app.config["REVENUECAT_SECRET_KEY"]:
        return jsonify({"error": "Webhook non configuré"}), 503
    if not hmac.compare_digest(request.headers.get("Authorization", "").encode(), expected.encode()):
        return jsonify({"error": "Non autorisé"}), 401

    body = request.get_json(silent=True)
    event = body.get("event") if isinstance(body, dict) else None
    if not isinstance(event, dict):
        return jsonify({"error": "Événement manquant"}), 400

    # Le contenu de l'événement ne sert qu'à savoir qui relire : l'état vient de l'API.
    ids = [event.get("app_user_id"), event.get("original_app_user_id")]
    for key in ("aliases", "transferred_from", "transferred_to"):
        ids += event.get(key) or []
    uids = {i for i in ids if isinstance(i, str) and _UID_PATTERN.fullmatch(i)}
    try:
        for uid in uids:
            # Ignore les inconnus (identifiants anonymes, comptes supprimés).
            if current_app.db.user_exists(uid):
                refresh_subscription(uid)
    except Exception:
        logger.exception("Webhook RevenueCat : synchronisation impossible")
        # RevenueCat réessaie tant qu'il ne reçoit pas un 200.
        return jsonify({"error": "Synchronisation impossible"}), 502
    return jsonify({"success": True})
