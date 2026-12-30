"""Quotas d'appels IA par utilisateur, pour borner la facture Vertex AI."""
import logging
from datetime import datetime, timedelta, timezone

from flask import current_app, g, jsonify

from services.subscriptions import current_plan

logger = logging.getLogger(__name__)

_MESSAGES = {
    "chat": "Tu as atteint la limite de messages à l'assistant. Réessaie un peu plus tard.",
    "process": "Tu as atteint la limite d'imports de cours. Réessaie un peu plus tard.",
    "case": "Tu as atteint la limite de cas cliniques. Réessaie un peu plus tard.",
}
_FREE_MESSAGES = {
    "chat": "Tu as utilisé tes {} messages gratuits du jour. Passe à Premium pour en avoir plus.",
    "process": "Tu as utilisé tes {} imports gratuits du jour. Passe à Premium pour en avoir plus.",
    "case": "Tu as utilisé tes {} cas cliniques gratuits du jour. Passe à Premium pour en avoir plus.",
}
_GLOBAL_MESSAGE = "L'IA est très sollicitée en ce moment. Réessaie plus tard."


def daily_limit(kind: str, config, plan: str) -> int:
    """Appels autorisés sur 24 h pour cette offre."""
    name = kind.upper()
    paid = config[f"AI_{name}_PER_DAY"]
    # L'offre gratuite ne dépasse jamais les offres payantes.
    return min(config[f"AI_FREE_{name}_PER_DAY"], paid) if plan == "free" else paid


def _limits(kind: str, config, plan: str) -> list:
    day = (86400, daily_limit(kind, config, plan))
    if kind == "chat":
        return [(60, config["AI_CHAT_PER_MINUTE"]), day]
    if kind == "case":
        return [(3600, config["AI_CASE_PER_HOUR"]), day]
    return [(3600, config["AI_PROCESS_PER_HOUR"]), day]


def ai_usage_summary(uid: str) -> list:
    """Consommation IA de l'utilisateur, pour l'afficher : par type, les appels
    sur 24 h, la limite quotidienne et, si une limite est atteinte (par minute,
    heure ou jour), la date à laquelle un appel redevient possible."""
    config = current_app.config
    now = datetime.now(timezone.utc)
    plan = current_plan(uid)
    summary = []
    for kind in ("chat", "process", "case"):
        limits = _limits(kind, config, plan)
        day_window, day_limit = limits[-1]
        times = current_app.db.ai_usage_times(uid, kind, (now - timedelta(seconds=day_window)).isoformat())
        blocked_until = None
        for window, max_calls in limits:
            since = (now - timedelta(seconds=window)).isoformat()
            in_window = [t for t in times if t > since]
            if len(in_window) >= max_calls:
                # Un appel redevient possible quand le plus ancien sort de la fenêtre.
                frees = datetime.fromisoformat(in_window[len(in_window) - max_calls]) + timedelta(seconds=window)
                if blocked_until is None or frees > blocked_until:
                    blocked_until = frees
        summary.append({
            "kind": kind,
            "used": len(times),
            "limit": day_limit,
            "blocked_until": blocked_until.isoformat() if blocked_until else None,
        })
    return summary


def consume_ai_quota(kind: str):
    """Réserve un appel IA pour ``g.uid``. Renvoie None si autorisé,
    sinon la réponse 429 à renvoyer telle quelle."""
    config = current_app.config
    # En production, l'IA est réservée aux emails vérifiés : créer des comptes
    # jetables en masse pour multiplier les quotas devient bien plus pénible.
    # (Les comptes Google sont vérifiés d'office.)
    if config.get("FIREBASE_VERIFY", True) and not getattr(g, "email_verified", False):
        return jsonify({
            "error": "Vérifie ton adresse email pour utiliser l'IA (lien envoyé à l'inscription).",
            "code": "email_not_verified",
        }), 403

    plan = current_plan(g.uid)
    limits = _limits(kind, config, plan)
    blocked = current_app.db.consume_ai_quota(g.uid, kind, limits, config["AI_GLOBAL_PER_DAY"])
    if blocked is None:
        return None
    upgrade = False
    if blocked == "global":
        logger.warning("Plafond IA global atteint (%s)", kind)
        message = _GLOBAL_MESSAGE
    else:
        logger.info("Quota IA atteint uid=%s kind=%s", g.uid, kind)
        message = _MESSAGES[kind]
        # On ne propose Premium que si le plafond du jour de l'offre gratuite est
        # atteint : s'abonner ne lève pas la limite par minute ou par heure.
        if plan == "free":
            day_ago = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
            used = len(current_app.db.ai_usage_times(g.uid, kind, day_ago))
            day = limits[-1][1]
            if used >= day and daily_limit(kind, config, "premium") > day:
                upgrade = True
                message = _FREE_MESSAGES[kind].format(day)
    return jsonify({"error": message, "code": "quota_exceeded", "upgrade": upgrade}), 429
