"""Régressions trouvées pendant la campagne ATP."""
import io
from concurrent.futures import ThreadPoolExecutor

import pytest

H = {"X-User-UID": "u1", "X-User-Name": "Test"}


def _account_xp(client):
    return client.get("/api/account", headers=H).get_json()["stats"]["xp"]


class TestLessonXpFarming:
    def test_replaying_a_completed_lesson_gives_no_xp(self, client):
        client.get("/api/paths", headers=H)
        assert client.post("/api/lessons/anatomy/1/complete", headers=H).status_code == 200
        xp = _account_xp(client)
        for _ in range(5):
            assert client.post("/api/lessons/anatomy/1/complete", headers=H).status_code == 200
        assert _account_xp(client) == xp

    @pytest.mark.parametrize("url", [
        "/api/lessons/anatomy/6/complete",        # verrouillée
        "/api/lessons/anatomy/inconnue/complete",  # n'existe pas
        "/api/lessons/cardiology/1/complete",      # mauvais parcours
    ])
    def test_locked_or_unknown_lesson_is_refused(self, client, url):
        client.get("/api/paths", headers=H)
        before = _account_xp(client)
        assert client.post(url, headers=H).status_code == 403
        assert _account_xp(client) == before


def test_concurrent_user_searches_do_not_fail(app):
    app.config["SEARCH_PER_MINUTE"] = 1000

    def search(_):
        return app.test_client().get("/api/users/search?q=te", headers=H).status_code

    with ThreadPoolExecutor(max_workers=10) as pool:
        codes = list(pool.map(search, range(100)))
    assert codes.count(200) == 100


@pytest.mark.parametrize("missing", ["generate_quiz", "generate_flashcards"])
def test_half_generated_course_is_not_saved(client, app, db, missing):
    setattr(app.ai, missing, lambda *args, **kwargs: [])
    from tests.integration.test_course_import_and_edit import _docx, _upload
    resp = _upload(client, _docx("Le coeur a quatre cavités."), "cours.docx")
    assert resp.status_code == 502
    assert "Réessaie" in resp.get_json()["error"]
    assert db.fetch_courses("u1") == []


@pytest.mark.parametrize("query", ["nephron", "NÉPHRON", "néphron"])
def test_course_search_ignores_accents(client, db, query):
    db.save_course("u1", "c1", {"nom": "Le néphron", "summary": "", "flashcards": [], "quiz": []})
    assert client.get(f"/api/search?q={query}", headers=H).get_json()["count"] == 1
