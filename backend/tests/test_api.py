"""Every case endpoint called as every role, compared with the permission table (members of the demo case and
outsiders); another case's data is never reachable by changing an id (IDOR); device trust; audit chain."""

import pytest
from fastapi.testclient import TestClient

from app.auth.permissions import PERMISSIONS
from app.main import AUDIT, app, verify_chain
from tests.helpers import auth

c = TestClient(app)
# demo case members (app/ingest/demo.py MEMBERS) and officers outside it, one per role
MEMBERS = {"IO": "RJ-CYB-2231", "AN": "RJ-CYB-3058", "RV": "RJ-LGL-0412", "AU": "RJ-AUD-0207"}
OUTSIDE = {"IO": "RJ-CYB-2290", "AN": "RJ-CYB-3311", "SV": "RJ-CYB-1102", "AD": "RJ-CYB-2690"}


def endpoints(case: str) -> list[tuple[str, str, dict | None, str]]:
    return [
        ("get", f"/api/v5/cases/{case}/files", None, "case.read"),
        ("get", f"/api/v5/cases/{case}/records?limit=5", None, "records.read"),
        ("get", f"/api/v5/cases/{case}/export", None, "records.export"),
        ("post", f"/api/v5/cases/{case}/analyse/contacts", {}, "analysis.run"),
        ("post", f"/api/v5/cases/{case}/ask", {"question": "Who talks to whom?"}, "ask"),
    ]


def _expect(role: str, action: str, member: bool) -> bool:
    return role in PERMISSIONS[action] and (member or (role == "SV" and action in {"case.read", "records.read", "records.export", "analysis.run", "ask"}))


@pytest.mark.parametrize(("role", "oid", "member"), [(r, o, True) for r, o in MEMBERS.items()] + [(r, o, False) for r, o in OUTSIDE.items()])
def test_matrix(demo_case: str, role: str, oid: str, member: bool) -> None:
    for method, path, body, action in endpoints(demo_case):
        r = getattr(c, method)(path, headers=auth(oid), **({"json": body} if body is not None else {}))
        assert (r.status_code == 200) == _expect(role, action, member), (role, oid, path, r.status_code, r.text[:200])


@pytest.mark.parametrize(("method", "path", "body", "action"), [("get", "/api/audit/verify", None, "audit.read")])
def test_unit_endpoints(method: str, path: str, body: dict | None, action: str) -> None:
    for role, oid in {**MEMBERS, **OUTSIDE}.items():
        r = getattr(c, method)(path, headers=auth(oid))
        assert (r.status_code == 200) == (role in PERMISSIONS[action]), (role, r.status_code)


def test_another_case_is_not_reachable_by_id(demo_case: str) -> None:
    """IDOR: a member of one case asks for a case, a file or a row that is not theirs."""
    from app.ingest import store
    other = "CR-2026-0999"
    if not any(x["id"] == other for x in store.cases()):
        store.create_case(other, "Another unit case", "RJ-CYB-2290", {"members": [["RJ-CYB-2290", "Lead IO"]]})
    io = auth("RJ-CYB-2231")
    for method, path, body, _ in endpoints(other):
        r = getattr(c, method)(path, headers=io, **({"json": body} if body is not None else {}))
        assert r.status_code in (403, 404), (path, r.status_code)
    fid = store.files(demo_case)[0]["id"]
    assert c.get(f"/api/v5/cases/{other}/files/{fid}", headers=io).status_code in (403, 404)
    assert c.get(f"/api/v5/cases/{other}/records/{fid}/2", headers=io).status_code in (403, 404)
    assert c.get(f"/api/v5/cases/{demo_case}/files/{fid}", headers=auth("RJ-CYB-2290")).status_code == 403
    assert other not in {x["id"] for x in c.get("/api/cases", headers=io).json()}
    for bad in ("../etc", "CR%2F..%2F0301", "x" * 60):
        assert c.get(f"/api/v5/cases/{bad}/files", headers=io).status_code in (403, 404)


def test_signed_out_is_refused(demo_case: str) -> None:
    path = f"/api/v5/cases/{demo_case}/analyse/contacts"
    assert c.post(path, json={}).status_code == 401  # no session at all
    assert c.post(path, json={}, headers=auth("nobody")).status_code == 401


def test_device_identity_recorded_from_proxy_only(demo_case: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANIK_REQUIRE_DEVICE", "1")
    h = auth("RJ-CYB-2231")
    path = f"/api/v5/cases/{demo_case}/analyse/contacts"
    assert c.post(path, json={}, headers=h).status_code == 401
    r = c.post(path, json={}, headers={**h, "X-Client-Cert-Fingerprint": "SHA256:ab12", "X-Client-Cert-Subject": "CN=STN-JPR-DESK-04"})
    assert r.status_code == 200
    assert '"device": "CN=STN-JPR-DESK-04"' in AUDIT[-1]["body"]


def test_answers_cite_rows_and_audit_chain_holds(demo_case: str) -> None:
    r = c.post(f"/api/v5/cases/{demo_case}/ask", json={"question": "Who did suspect 1 call most?"}, headers=auth("RJ-CYB-2231")).json()
    assert r["facts"] and all(f.get("cite") for f in r["facts"])
    assert verify_chain()
    saved = AUDIT[0]["body"]
    AUDIT[0]["body"] = saved + " tampered"  # any change to any event must break the chain
    try:
        assert not verify_chain()
    finally:
        AUDIT[0]["body"] = saved


def test_guilt_questions_are_refused(demo_case: str) -> None:
    r = c.post(f"/api/v5/cases/{demo_case}/ask", json={"question": "Who is the mastermind?"}, headers=auth("RJ-CYB-2231")).json()
    assert r["intent"] == "refuse" and not r["facts"]
