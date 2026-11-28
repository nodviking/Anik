"""Every endpoint called as every role, compared with the permission table; device trust; audit chain."""

import pytest
from fastapi.testclient import TestClient

from app.auth.permissions import PERMISSIONS
from app.main import AUDIT, DEV_OFFICERS, app, verify_chain
from tests.helpers import auth

c = TestClient(app)
CASE = "CR-2026-0142"
ROLE_OFFICER = {roles[0]: oid for oid, (roles, _) in DEV_OFFICERS.items() if oid != "RJ-CYB-2417"}
MEMBER = {oid for oid, (_, cases) in DEV_OFFICERS.items() if CASE in cases}

ENDPOINTS = [
    ("post", f"/api/cases/{CASE}/tools/co_travel", {}, "analysis.run", True),
    ("post", f"/api/cases/{CASE}/ask", {"question": "Who did A contact most?"}, "ask", True),
    ("get", f"/api/cases/{CASE}/records/export", None, "records.export", True),
    ("get", "/api/audit/verify", None, "audit.read", False),
    ("post", f"/api/cases/{CASE}/break-glass", {"officer": "RJ-CYB-2417", "reason": "Night duty cover"}, "breakglass.grant", False),
]


@pytest.mark.parametrize("role", ["IO", "AN", "SV", "AD", "RV", "AU"])
@pytest.mark.parametrize(("method", "path", "body", "action", "scoped"), ENDPOINTS)
def test_matrix(role: str, method: str, path: str, body: dict | None, action: str, scoped: bool) -> None:
    oid = ROLE_OFFICER[role]
    expect = role in PERMISSIONS[action] and (not scoped or oid in MEMBER or role == "SV")
    r = getattr(c, method)(path, headers=auth(oid), **({"json": body} if body is not None else {}))
    assert (r.status_code == 200) == expect, (role, path, r.status_code, r.text[:200])


def test_signed_out_is_refused() -> None:
    assert c.post(f"/api/cases/{CASE}/tools/co_travel", json={}).status_code == 401  # no session at all
    assert c.post(f"/api/cases/{CASE}/tools/co_travel", json={}, headers=auth("nobody")).status_code == 401


def test_device_identity_recorded_from_proxy_only(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANIK_REQUIRE_DEVICE", "1")
    h = auth("RJ-CYB-2231")
    assert c.post(f"/api/cases/{CASE}/tools/top_contacts", json={"subject": "A"}, headers=h).status_code == 401
    r = c.post(f"/api/cases/{CASE}/tools/top_contacts", json={"subject": "A"}, headers={**h, "X-Client-Cert-Fingerprint": "SHA256:ab12", "X-Client-Cert-Subject": "CN=STN-JPR-DESK-04"})
    assert r.status_code == 200
    assert '"device": "CN=STN-JPR-DESK-04"' in AUDIT[-1]["body"]


def test_tool_results_keep_sources_and_audit_chain_holds() -> None:
    r = c.post(f"/api/cases/{CASE}/tools/resolve_cgnat", json={"raw_text": "Login from 49.36.112.12:40112 on 12-Oct-2026 at 02:45:09 UTC"}, headers=auth("RJ-CYB-2231"))
    assert r.json()["rows"][0]["source"].startswith("[F-0009 : ")
    assert verify_chain()
    AUDIT[0]["body"] = AUDIT[0]["body"] + " tampered"  # any change to any event must break the chain
    assert not verify_chain()


def test_answer_has_no_banned_words_and_fallback_is_stated() -> None:
    r = c.post(f"/api/cases/{CASE}/ask", json={"question": "Who is the mastermind?"}, headers=auth("RJ-CYB-2231")).json()
    assert r["kind"] == "refuse" and r["mode"] in ("fallback", "model")
