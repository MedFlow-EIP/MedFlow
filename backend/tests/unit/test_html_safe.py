from services.html_safe import sanitize_summary

TRAP = (
    '<h2>Titre</h2><p onclick="x()">A &amp; B</p><script>alert(1)</script>'
    '<iframe src="http://evil"></iframe><img src="http://evil/x.png" onerror=alert(1)>'
    '<a href="http://evil">lien</a><scr<script>x</script>ipt>alert(2)</script>'
)


def test_removes_dangerous_tags_keeps_formatting():
    out = sanitize_summary(TRAP)
    for bad in ("<script", "<iframe", "<img", "<a ", "onclick", "href", "alert(1)"):
        assert bad not in out
    assert "<h2>Titre</h2>" in out and "<p>A &amp; B</p>" in out


def test_idempotent_and_deterministic():
    once = sanitize_summary(TRAP)
    assert sanitize_summary(once) == once


def test_none_and_plain_text():
    assert sanitize_summary(None) == ""
    assert sanitize_summary("a < b & c") == "a &lt; b &amp; c"


def test_api_serves_sanitized_summary(client, db, uid, sample_course_payload):
    """Régression F110 : un résumé déjà stocké avec du HTML piégé est servi propre."""
    db.save_course(uid, "trap", {**sample_course_payload, "summary": TRAP})
    res = client.get("/api/course/trap", headers={"X-User-UID": uid})
    assert res.status_code == 200
    summary = res.get_json()["summary"]
    assert "<script" not in summary and "<iframe" not in summary and "<img" not in summary
    assert "<h2>Titre</h2>" in summary
