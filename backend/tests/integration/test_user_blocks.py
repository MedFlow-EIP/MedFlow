"""Blocage et signalement d'utilisateurs (exigence App Store pour les
fonctions sociales : recherche, amis, classement, défis)."""


def _h(uid, name):
    return {"X-User-UID": uid, "X-User-Name": name}


ALICE = _h("alice-b", "Alice Bloqueuse")
BOB = _h("bob-b", "Bob Genant")


def _register(client, *headers):
    for h in headers:
        client.get("/api/paths", headers=h)


def _make_friends(client):
    client.post("/api/friends/request", json={"uid": "bob-b"}, headers=ALICE)
    client.post("/api/friends/respond", json={"uid": "alice-b", "accept": True}, headers=BOB)


def _search(client, headers, q):
    return [r["uid"] for r in client.get(f"/api/users/search?q={q}", headers=headers).get_json()["results"]]


def _leaderboard(client, headers):
    return [e["uid"] for e in client.get("/api/leaderboard?limit=50", headers=headers).get_json()["entries"]]


class TestBlock:
    def test_block_removes_friendship_and_hides_both_ways(self, client):
        _register(client, ALICE, BOB)
        _make_friends(client)
        assert any(f["uid"] == "bob-b" for f in client.get("/api/friends", headers=ALICE).get_json()["friends"])

        resp = client.post("/api/users/bob-b/block", headers=ALICE)
        assert resp.status_code == 200

        assert client.get("/api/friends", headers=ALICE).get_json()["friends"] == []
        assert client.get("/api/friends", headers=BOB).get_json()["friends"] == []
        assert "bob-b" not in _search(client, ALICE, "Bob")
        assert "alice-b" not in _search(client, BOB, "Alice")
        assert "bob-b" not in _leaderboard(client, ALICE)
        assert "alice-b" not in _leaderboard(client, BOB)

    def test_blocked_list_and_unblock(self, client):
        _register(client, ALICE, BOB)
        client.post("/api/users/bob-b/block", headers=ALICE)

        blocked = client.get("/api/users/blocked", headers=ALICE).get_json()["blocked"]
        assert blocked == [{"uid": "bob-b", "displayName": "Bob Genant", "avatarUrl": None}]

        assert client.delete("/api/users/bob-b/block", headers=ALICE).status_code == 200
        assert client.get("/api/users/blocked", headers=ALICE).get_json()["blocked"] == []
        assert "bob-b" in _search(client, ALICE, "Bob")

    def test_blocked_user_request_is_silently_dropped(self, client):
        _register(client, ALICE, BOB)
        client.post("/api/users/bob-b/block", headers=ALICE)

        resp = client.post("/api/friends/request", json={"uid": "alice-b"}, headers=BOB)
        assert resp.status_code == 200
        assert resp.get_json()["status"] == "pending"
        assert client.get("/api/friends/requests", headers=ALICE).get_json()["received"] == []

    def test_blocker_must_unblock_before_request(self, client):
        _register(client, ALICE, BOB)
        client.post("/api/users/bob-b/block", headers=ALICE)

        resp = client.post("/api/friends/request", json={"uid": "bob-b"}, headers=ALICE)
        assert resp.status_code == 409

    def test_cannot_block_self(self, client):
        _register(client, ALICE)
        assert client.post("/api/users/alice-b/block", headers=ALICE).status_code == 400

    def test_block_requires_auth(self, client):
        assert client.post("/api/users/bob-b/block").status_code in (400, 401)


class TestReport:
    def test_report_saved_with_profile_snapshot(self, client, db):
        _register(client, ALICE, BOB)
        resp = client.post("/api/users/bob-b/report", json={"reason": "name", "comment": "insultant"}, headers=ALICE)
        assert resp.status_code == 201

        with db.connection() as conn:
            row = conn.execute("SELECT * FROM user_reports").fetchone()
        assert row["reporter_uid"] == "alice-b"
        assert row["reported_uid"] == "bob-b"
        assert row["reason"] == "name"
        assert row["comment"] == "insultant"
        assert row["reported_name"] == "Bob Genant"
        # Signaler seul ne bloque pas.
        assert client.get("/api/users/blocked", headers=ALICE).get_json()["blocked"] == []

    def test_report_and_block(self, client):
        _register(client, ALICE, BOB)
        resp = client.post("/api/users/bob-b/report", json={"reason": "harassment", "block": True}, headers=ALICE)
        assert resp.status_code == 201
        assert [b["uid"] for b in client.get("/api/users/blocked", headers=ALICE).get_json()["blocked"]] == ["bob-b"]

    def test_invalid_reason_or_self(self, client):
        _register(client, ALICE, BOB)
        assert client.post("/api/users/bob-b/report", json={"reason": "nope"}, headers=ALICE).status_code == 400
        assert client.post("/api/users/alice-b/report", json={"reason": "spam"}, headers=ALICE).status_code == 400

    def test_rate_limited(self, client):
        _register(client, ALICE, BOB)
        for _ in range(10):
            assert client.post("/api/users/bob-b/report", json={"reason": "spam"}, headers=ALICE).status_code == 201
        assert client.post("/api/users/bob-b/report", json={"reason": "spam"}, headers=ALICE).status_code == 429


class TestAccountDeletion:
    def test_blocks_and_reports_erased(self, client, db):
        _register(client, ALICE, BOB)
        client.post("/api/users/bob-b/report", json={"reason": "photo", "block": True}, headers=ALICE)

        db.delete_user_data("alice-b")

        with db.connection() as conn:
            assert conn.execute("SELECT COUNT(*) FROM user_blocks").fetchone()[0] == 0
            assert conn.execute("SELECT COUNT(*) FROM user_reports").fetchone()[0] == 0
