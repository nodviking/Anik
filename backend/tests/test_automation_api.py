"""Every automation endpoint called as every role. Auditors and administrators see job metadata only; non-members
see nothing of a case."""

import pytest
from fastapi.testclient import TestClient

from app import state
from app.automation import load_all
from app.jobs import runner
from app.main import DEV_OFFICERS, SESSION_TOKEN, app

load_all()
CASE = "CR-2026-0214"
ROLE_OF = {r[0][0]: o for o, r in reversed(list(DEV_OFFICERS.items()))}  # one officer per role
c = TestClient(app)


def h(officer: str) -> dict:
    return {"X-Officer-Id": officer, "X-Anik-Token": SESSION_TOKEN}


@pytest.fixture(autouse=True)
def fresh(tmp_path, monkeypatch):
    monkeypatch.setenv("ANIK_STATE_DIR", str(tmp_path))
    state.reset_for_tests()
    yield
    state.reset_for_tests()


@pytest.fixture
def job():
    j = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="test", case_id=CASE, inputs={"echo": "case data"})
    runner.run_due()
    return j["id"]


def test_jobs_list_by_role(job) -> None:
    exp = {"IO": "full", "AN": "full", "SV": "full", "RV": "full", "AU": "meta", "AD": "meta"}
    for role, officer in ROLE_OF.items():
        r = c.get(f"/api/jobs?case={CASE}", headers=h(officer))
        if role == "AU":  # the training auditor is not on this case, but audits the unit's runner
            assert r.status_code == 200 and all(x["metadata_only"] for x in r.json())
            continue
        assert r.status_code == 200, (role, r.text)
        rows = r.json()
        assert rows and rows[0]["id"] == job
        if exp[role] == "meta":
            assert rows[0]["metadata_only"] and "inputs" not in rows[0] and "output" not in rows[0], role
        else:
            assert rows[0]["output"] == {"ok": True, "echo": "case data"}, role


def test_non_member_sees_no_case_jobs(job) -> None:
    j = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="t", case_id="CR-2026-0131")
    runner.run_due()
    # the co-investigator is not a member of CR-2026-0131
    assert c.get("/api/jobs?case=CR-2026-0131", headers=h("RJ-CYB-2417")).status_code == 403
    assert c.get(f"/api/jobs/{j['id']}", headers=h("RJ-CYB-2417")).status_code == 404
    assert all(x["case_id"] != "CR-2026-0131" for x in c.get("/api/jobs", headers=h("RJ-CYB-2417")).json())


def test_job_detail_and_cancel_rerun_rights(job) -> None:
    assert c.get(f"/api/jobs/{job}", headers=h("RJ-CYB-2231")).json()["output"]["echo"] == "case data"
    assert c.get(f"/api/jobs/{job}", headers=h("RJ-CYB-2690")).json()["metadata_only"]
    for officer, code in [("RJ-CYB-2231", 200), ("RJ-CYB-1102", 200), ("RJ-CYB-3058", 403), ("RJ-CYB-2417", 403), ("RJ-LGL-0412", 403), ("RJ-AUD-0207", 403), ("RJ-CYB-2690", 403)]:
        assert c.post(f"/api/jobs/{job}/rerun", headers=h(officer)).status_code == code, officer


def test_status_open_to_supervisor_admin_auditor_only(job) -> None:
    for role, officer in ROLE_OF.items():
        r = c.get("/api/automation/status", headers=h(officer))
        assert r.status_code == (200 if role in ("SV", "AD", "AU") else 403), role
    s = c.get("/api/automation/status", headers=h("RJ-CYB-2690")).json()
    assert {"queued", "running", "failures", "last_nightly"} <= set(s)


def test_intake_and_refresh_endpoints_by_role(fresh_state) -> None:
    from app.automation import intake
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    for officer, code, meta in [("RJ-CYB-2231", 200, False), ("RJ-CYB-2417", 200, False), ("RJ-CYB-3058", 200, False), ("RJ-CYB-1102", 200, False),
                                ("RJ-LGL-0412", 200, False), ("RJ-AUD-0207", 403, None), ("RJ-CYB-2690", 403, None)]:
        r = c.get(f"/api/cases/{CASE}/refresh/latest", headers=h(officer))
        assert r.status_code == code, officer
        if code == 200:
            assert isinstance(r.json()["lines"], list) and r.json()["metadata_only"] is meta
    for officer, code in [("RJ-CYB-2231", 200), ("RJ-CYB-3058", 200), ("RJ-LGL-0412", 200), ("RJ-CYB-2690", 403)]:
        assert c.get(f"/api/cases/{CASE}/intake", headers=h(officer)).status_code == code, officer
    # resolving a held file needs evidence.upload: IO and AN only
    for officer, code in [("RJ-LGL-0412", 403), ("RJ-CYB-1102", 403)]:
        assert c.post(f"/api/cases/{CASE}/intake/resolve", json={"sha256": "x", "seen_at": 0, "action": "dismiss"}, headers=h(officer)).status_code == code, officer
    assert c.post(f"/api/cases/{CASE}/intake/resolve", json={"sha256": "x", "seen_at": 0, "action": "dismiss"}, headers=h("RJ-CYB-2231")).status_code == 404


def test_items_are_private_to_their_recipient(fresh_state) -> None:
    from app.automation import items
    it = items.deliver("RJ-CYB-2231", kind="t", title="For the lead IO", case_id=CASE)
    assert [i["id"] for i in c.get("/api/automation/items", headers=h("RJ-CYB-2231")).json()] == [it["id"]]
    assert c.get("/api/automation/items", headers=h("RJ-CYB-2417")).json() == []
    assert c.post(f"/api/automation/items/{it['id']}/dismiss", headers=h("RJ-CYB-2417")).status_code == 404
    assert c.post(f"/api/automation/items/{it['id']}/dismiss", headers=h("RJ-CYB-2231")).json()["state"] == "dismissed"
    assert c.get("/api/automation/items", headers=h("RJ-CYB-2231")).json() == []


def test_case_automation_controls_by_role(fresh_state) -> None:
    for o, code in [("RJ-CYB-2231", 200), ("RJ-CYB-1102", 200), ("RJ-CYB-2417", 403), ("RJ-CYB-3058", 403), ("RJ-LGL-0412", 403), ("RJ-AUD-0207", 403), ("RJ-CYB-2690", 403)]:
        r = c.post(f"/api/cases/{CASE}/automation", json={"key": "drafts", "enabled": False}, headers=h(o))
        assert r.status_code == code, (o, r.text)
    s = c.get(f"/api/cases/{CASE}/automation", headers=h("RJ-CYB-2417")).json()
    assert not s["can_change"] and next(a for a in s["automations"] if a["key"] == "drafts")["enabled"] is False
    assert c.get(f"/api/cases/{CASE}/automation", headers=h("RJ-CYB-2231")).json()["can_change"]
    assert c.post(f"/api/cases/{CASE}/automation", json={"key": "paused", "enabled": True}, headers=h("RJ-CYB-2231")).json()["paused"]
    u = c.get("/api/automation/unit", headers=h("RJ-CYB-1102")).json()
    assert next(x for x in u["cases"] if x["case_id"] == CASE)["paused"] is True
    for o in ("RJ-CYB-2231", "RJ-CYB-2690", "RJ-AUD-0207"):
        assert c.get("/api/automation/unit", headers=h(o)).status_code == 403, o
