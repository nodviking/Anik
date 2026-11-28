"""Security item 2 (server side): the page receives only what the signed-in officer may see. Case details for anyone
who may read the case; subjects and operator files only for roles that may read records; allowed routes, not the
route table."""

from fastapi.testclient import TestClient

from app.main import app
from tests.helpers import auth

c = TestClient(app)
CASE = "CR-2026-0214"


def test_auditor_gets_details_but_no_files_or_subjects() -> None:
    au = auth("RJ-AUD-0207")
    me = c.get("/api/me", headers=au).json()
    assert "password" not in str(me) and "pw_hash" not in str(me) and "E3" not in me["routes"] and "P8" in me["routes"]
    assert c.get(f"/api/cases/{CASE}/originals", headers=au).status_code == 403
    assert c.get("/api/reference-files/cell_master.csv", headers=au).status_code == 403
    for o in ("RJ-CYB-1102",):  # a supervisor reads records of unit cases
        assert c.get(f"/api/cases/{CASE}/originals", headers=auth(o)).status_code == 200


def test_io_gets_files_and_subjects_of_member_cases_only() -> None:
    io = auth("RJ-CYB-2417")
    cases = {x["id"]: x for x in c.get("/api/cases", headers=io).json()}
    assert CASE in cases and cases[CASE]["subjects"] and cases[CASE]["records"]
    assert "CR-2025-0877" not in cases  # not a member
    files = c.get(f"/api/cases/{CASE}/originals", headers=io).json()
    assert len(files) >= 29 and all("path" not in f for f in files)
    text = c.get(f"/api/cases/{CASE}/originals/{files[0]['sha256']}/text", headers=io)
    assert text.status_code == 200 and len(text.text) > 100
    assert c.get(f"/api/cases/{CASE}/originals/{'0' * 64}/text", headers=io).status_code == 404
    assert c.get("/api/directory", headers=io).status_code == 200 and "pw_hash" not in c.get("/api/directory", headers=io).text


def test_password_change_needs_the_current_password() -> None:
    io = auth("RJ-CYB-3311")
    assert c.post("/api/auth/password", json={"current": "wrong", "new": "Another-passw0rd"}, headers=io).status_code == 400
    assert c.post("/api/auth/password", json={"current": "Anik@2026", "new": "short1"}, headers=io).status_code == 400
    assert c.post("/api/auth/password", json={"current": "Anik@2026", "new": "Another-passw0rd"}, headers=io).json()["ok"]


def test_unlock_checks_the_password_on_the_server() -> None:
    io = auth("RJ-CYB-2290")
    assert c.post("/api/auth/unlock", json={"password": "wrong"}, headers=io).status_code == 401
    assert c.post("/api/auth/unlock", json={"password": "Anik@2026"}, headers=io).json() == {"ok": True}


def test_only_the_administrator_issues_a_temporary_password() -> None:
    assert c.post("/api/admin/users/RJ-CYB-2290/temp-password", json={}, headers=auth("RJ-CYB-2231")).status_code == 403
    r = c.post("/api/admin/users/RJ-CYB-2290/temp-password", json={}, headers=auth("RJ-CYB-2690"))
    assert r.status_code == 200 and r.json()["password"].startswith("Temp-")
    from app.auth import sessions
    assert sessions.check_password("RJ-CYB-2290", r.json()["password"]) == "ok"
