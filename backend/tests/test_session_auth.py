"""Item 1 of the security fixes: identity comes only from a signed, expiring session issued by the unit server after
password and second factor. A header a client can set (X-Officer-Id) is never trusted."""

import time

from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app, base_url="https://testserver")
CASE = "CR-2026-0214"
PW = "Anik@2026"


def sign_in(officer: str, client: TestClient | None = None) -> TestClient:
    """The real flow: password, then the authenticator code. Returns a client holding the session cookie."""
    from app.auth import sessions

    cl = client or TestClient(app, base_url="https://testserver")
    r = cl.post("/api/auth/login", json={"officer_id": officer, "password": PW})
    assert r.status_code == 200, r.text
    code = sessions.totp_now(officer)
    r = cl.post("/api/auth/verify", json={"code": code})
    assert r.status_code == 200, r.text
    return cl


def test_forged_header_without_a_session_is_refused(fresh_state) -> None:
    for path in (f"/api/cases/{CASE}/records?limit=1", "/api/automation/items", "/api/jobs", "/api/watchlist"):
        r = TestClient(app, base_url="https://testserver").get(path, headers={"X-Officer-Id": "RJ-CYB-2231"})
        assert r.status_code == 401, (path, r.status_code)


def test_analyst_session_cannot_reach_supervisor_endpoints(fresh_state) -> None:
    an = sign_in("RJ-CYB-3058")
    assert an.get("/api/me").json()["officer"]["id"] == "RJ-CYB-3058"
    assert an.get("/api/automation/unit").status_code == 403
    assert an.post(f"/api/cases/{CASE}/break-glass", json={"officer": "RJ-CYB-3058", "reason": "x"}).status_code == 403
    # a forged header beside a real session changes nothing: the session decides
    assert an.get("/api/automation/unit", headers={"X-Officer-Id": "RJ-CYB-1102"}).status_code == 403
    sv = sign_in("RJ-CYB-1102")
    assert sv.get("/api/automation/unit").status_code == 200


def test_cookie_is_httponly_secure_strict_and_signed(fresh_state) -> None:
    cl = TestClient(app, base_url="https://testserver")
    r = cl.post("/api/auth/login", json={"officer_id": "RJ-CYB-2231", "password": PW})
    sc = r.headers["set-cookie"].lower()
    assert "httponly" in sc and "secure" in sc and "samesite=strict" in sc
    assert cl.get("/api/me").status_code == 401  # a password alone is not a session
    from app.auth import sessions
    cl.post("/api/auth/verify", json={"code": sessions.totp_now("RJ-CYB-2231")})
    tok = cl.cookies.get("anik_session")
    assert cl.get("/api/me").status_code == 200
    bad = tok[:-2] + ("AA" if not tok.endswith("AA") else "BB")
    assert TestClient(app, base_url="https://testserver").get("/api/me", cookies={"anik_session": bad}).status_code == 401  # tampered signature


def test_wrong_password_code_expiry_logout_and_lockout(fresh_state) -> None:
    from app.auth import sessions
    cl = TestClient(app, base_url="https://testserver")
    assert cl.post("/api/auth/login", json={"officer_id": "RJ-CYB-2231", "password": "wrong"}).status_code == 401
    cl.post("/api/auth/login", json={"officer_id": "RJ-CYB-2231", "password": PW})
    assert cl.post("/api/auth/verify", json={"code": "000000" if sessions.totp_now("RJ-CYB-2231") != "000000" else "111111"}).status_code == 401
    ok = sign_in("RJ-CYB-2231")
    assert ok.get("/api/me").status_code == 200
    ok.post("/api/auth/logout")
    assert ok.get("/api/me").status_code == 401  # revoked on the server, not only cleared in the browser
    tok = sessions.issue("RJ-CYB-2231", ttl_s=-1)  # an expired session
    assert TestClient(app, base_url="https://testserver").get("/api/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401
    for _ in range(5):
        TestClient(app, base_url="https://testserver").post("/api/auth/login", json={"officer_id": "RJ-CYB-2417", "password": "wrong"})
    assert TestClient(app, base_url="https://testserver").post("/api/auth/login", json={"officer_id": "RJ-CYB-2417", "password": PW}).status_code == 423
    assert time.time() > 0
