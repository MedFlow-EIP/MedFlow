"""Offres payantes (F47/F48). RevenueCat fait foi : il valide les reçus Apple et
Google, le serveur recopie l'abonnement actif dans la table ``subscriptions``."""
from datetime import datetime, timezone
from urllib.parse import quote

import requests
from flask import current_app

# Droits (« entitlements ») configurés dans RevenueCat, du plus fort au plus faible.
PAID_PLANS = ("university", "premium")
_API_URL = "https://api.revenuecat.com/v1/subscribers/"


def _parse(date: str) -> datetime:
    return datetime.fromisoformat(date.replace("Z", "+00:00"))


def _is_active(expires_at: str | None) -> bool:
    return expires_at is None or _parse(expires_at) > datetime.now(timezone.utc)


def current_plan(uid: str) -> str:
    """« free », « premium » ou « university »."""
    subscription = current_app.db.get_subscription(uid)
    # Une offre de démonstration ne vaut plus rien dès que le mode est coupé.
    if subscription and subscription.get("store") == "demo" and not current_app.config["DEMO_PURCHASES"]:
        return "free"
    if subscription and _is_active(subscription["expires_at"]):
        return subscription["plan"]
    return "free"


def _active_subscription(subscriber: dict) -> dict | None:
    entitlements = subscriber.get("entitlements") or {}
    for plan in PAID_PLANS:
        entitlement = entitlements.get(plan)
        if not entitlement:
            continue
        expires_at = entitlement.get("expires_date")
        # Paiement en échec : l'accès reste ouvert pendant le délai de grâce.
        grace = entitlement.get("grace_period_expires_date")
        if expires_at and grace and _parse(grace) > _parse(expires_at):
            expires_at = grace
        if not _is_active(expires_at):
            continue
        product_id = entitlement.get("product_identifier")
        purchase = (subscriber.get("subscriptions") or {}).get(product_id) or {}
        return {"plan": plan, "expires_at": expires_at, "product_id": product_id, "store": purchase.get("store")}
    return None


def refresh_subscription(uid: str) -> None:
    """Relit l'abonnement auprès de RevenueCat et l'enregistre. Lève en cas
    d'échec réseau : l'abonnement enregistré est alors conservé."""
    response = requests.get(
        _API_URL + quote(uid, safe=""),
        headers={"Authorization": f"Bearer {current_app.config['REVENUECAT_SECRET_KEY']}"},
        timeout=10,
    )
    response.raise_for_status()
    current_app.db.set_subscription(uid, _active_subscription(response.json()["subscriber"]))
