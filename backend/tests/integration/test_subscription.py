"""Offres et abonnement (F47/F48) : droits relus auprès de RevenueCat, plafonds par offre."""
from datetime import datetime, timedelta, timezone

import pytest

from services import subscriptions


def _headers(uid="u1"):
    return {"X-User-UID": uid, "X-User-Name": "Testeur"}


def _date(days):
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


@pytest.fixture
def revenuecat(app, monkeypatch):
    """RevenueCat simulé : ``revenuecat[uid]`` = droits renvoyés pour ce compte."""
    app.config["REVENUECAT_SECRET_KEY"] = "sk_test"
    app.config["REVENUECAT_WEBHOOK_AUTH"] = "Bearer hook-secret"
    entitlements = {}

    class _Response:
        def __init__(self, uid):
            self.uid = uid

        def raise_for_status(self):
            if entitlements.get(self.uid) == "down":
                raise RuntimeError("RevenueCat indisponible")

        def json(self):
            return {"subscriber": {"entitlements": entitlements.get(self.uid, {}), "subscriptions": {}}}

    monkeypatch.setattr(subscriptions.requests, "get", lambda url, **_: _Response(url.rsplit("/", 1)[1]))
    return entitlements


def _premium(days=30, **extra):
    return {"premium": {"expires_date": _date(days), "product_identifier": "medflow_premium", **extra}}


def _sync(client, uid="u1"):
    return client.post("/api/subscription/sync", headers=_headers(uid))


def _plan(client, uid="u1"):
    return client.get("/api/subscription", headers=_headers(uid)).get_json()["plan"]


def _webhook(client, event, auth="Bearer hook-secret"):
    return client.post("/api/webhooks/revenuecat", json={"event": event}, headers={"Authorization": auth})


def _chat(client, uid="u1"):
    return client.post("/chat", json={"message": "Bonjour"}, headers=_headers(uid))


def test_new_account_is_free_with_limits(client, app):
    app.config.update(AI_FREE_CHAT_PER_DAY=15, AI_CHAT_PER_DAY=60)
    body = client.get("/api/subscription", headers=_headers()).get_json()
    assert body["plan"] == "free"
    assert body["limits"]["free"]["chat"] == 15
    assert body["limits"]["premium"]["chat"] == 60


def test_free_limit_offers_upgrade_and_premium_lifts_it(client, app, revenuecat):
    app.config["AI_FREE_CHAT_PER_DAY"] = 1
    assert _chat(client).status_code == 200
    blocked = _chat(client)
    assert blocked.status_code == 429
    assert blocked.get_json()["upgrade"] is True

    revenuecat["u1"] = _premium()
    assert _sync(client).get_json()["plan"] == "premium"
    assert _chat(client).status_code == 200


def test_per_minute_limit_does_not_offer_upgrade(client, app):
    app.config["AI_CHAT_PER_MINUTE"] = 1
    _chat(client)
    assert _chat(client).get_json()["upgrade"] is False


def test_university_wins_over_premium(client, revenuecat):
    revenuecat["u1"] = {**_premium(), "university": {"expires_date": _date(300)}}
    assert _sync(client).get_json()["plan"] == "university"


def test_expired_entitlement_is_free_unless_in_grace_period(client, revenuecat):
    revenuecat["u1"] = _premium(days=-1)
    assert _sync(client).get_json()["plan"] == "free"
    revenuecat["u1"] = _premium(days=-1, grace_period_expires_date=_date(3))
    assert _sync(client).get_json()["plan"] == "premium"


def test_stored_subscription_expires_without_webhook(client, db):
    db.set_subscription("u1", {"plan": "premium", "expires_at": _date(-1)})
    assert _plan(client) == "free"


def test_failed_check_keeps_stored_plan(client, db, revenuecat):
    db.set_subscription("u1", {"plan": "premium", "expires_at": _date(10)})
    revenuecat["u1"] = "down"
    assert _sync(client).status_code == 502
    assert _plan(client) == "premium"


def test_sync_unavailable_without_key(client):
    assert _sync(client).status_code == 503


def test_webhook_updates_known_accounts_only(client, db, revenuecat):
    _plan(client)  # inscrit u1
    revenuecat["u1"] = _premium()
    revenuecat["ghost"] = _premium()
    event = {"type": "INITIAL_PURCHASE", "app_user_id": "u1", "aliases": ["$RCAnonymousID:abc", "ghost"]}
    assert _webhook(client, event).status_code == 200
    assert _plan(client) == "premium"
    assert db.get_subscription("ghost") is None

    revenuecat["u1"] = {}
    _webhook(client, {"type": "EXPIRATION", "app_user_id": "u1"})
    assert _plan(client) == "free"


def test_webhook_rejects_bad_secret_and_asks_for_retry(client, revenuecat):
    _plan(client)
    assert _webhook(client, {"app_user_id": "u1"}, auth="Bearer wrong").status_code == 401
    revenuecat["u1"] = "down"
    assert _webhook(client, {"app_user_id": "u1"}).status_code == 502


def test_account_deletion_removes_subscription(db):
    db.set_subscription("u1", {"plan": "premium", "expires_at": None})
    db.delete_user_data("u1")
    assert db.get_subscription("u1") is None


def _demo(client, plan, uid="u1"):
    return client.post("/api/subscription/demo", json={"plan": plan}, headers=_headers(uid))


def test_demo_purchase_is_off_by_default(client):
    assert _demo(client, "premium").status_code == 404
    assert _plan(client) == "free"


def test_demo_purchase_upgrades_and_cancels(client, app):
    app.config["DEMO_PURCHASES"] = True
    assert _demo(client, "premium").get_json()["plan"] == "premium"
    assert _demo(client, "free").get_json()["plan"] == "free"
    assert _demo(client, "gold").status_code == 400
    # Université : sur devis uniquement, jamais en libre-service.
    assert _demo(client, "university").status_code == 400


def test_demo_plan_ends_when_mode_is_turned_off(client, app):
    app.config["DEMO_PURCHASES"] = True
    _demo(client, "premium")
    app.config["DEMO_PURCHASES"] = False
    assert _plan(client) == "free"


def test_demo_never_touches_a_paid_subscription(client, app, db):
    app.config["DEMO_PURCHASES"] = True
    db.set_subscription("u1", {"plan": "premium", "expires_at": _date(10), "store": "play_store"})
    assert _demo(client, "free").status_code == 409
    assert _plan(client) == "premium"
