"""Drafted requisitions: from leads with no data in the case, linked to rows, never sent, one Inbox item per refresh."""

from fastapi.testclient import TestClient

from app import auditlog
from app.automation import drafts, intake, items, load_all
from app.jobs import runner
from app.main import SESSION_TOKEN, app

load_all()
CASE = "CR-2026-0214"
c = TestClient(app)


def h(o: str) -> dict:
    return {"X-Officer-Id": o, "X-Anik-Token": SESSION_TOKEN}


def seed_and_run() -> None:
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()


def test_drafts_for_identifiers_without_data(fresh_state) -> None:
    seed_and_run()
    ds = drafts.drafts(CASE)
    vals = {(d["id_type"], d["id_value"]) for d in ds}
    assert ("Number", "8107354926") in vals  # at every tower dump site, no CDR of its own
    assert ("Number", "9772650381") not in vals  # the hub has its own CDR in the case
    for d in ds:
        assert d["sources"] and d["note"].startswith("Drafted automatically from ") and d["note"].endswith("Check before submitting.")
        assert d["left_for_io"] == ["legal authority", "date range and its justification", "signature"] and d["status"] == "open"
    it = items.for_officer("RJ-CYB-2231", kind="requisition.drafts")
    assert len(it) == 1 and str(len(ds)) in it[0]["title"]
    assert not items.for_officer("RJ-CYB-2417", kind="requisition.drafts")


def test_never_drafted_twice_and_never_sent(fresh_state) -> None:
    seed_and_run()
    n = len(drafts.drafts(CASE))
    runner.rerun(runner.list_jobs(types=["requisition.drafts"])[0]["id"], "RJ-CYB-2231")
    runner.run_due()
    assert len(drafts.drafts(CASE)) == n and len(items.for_officer("RJ-CYB-2231", kind="requisition.drafts")) == 1
    assert not any(e["event"].endswith(("sent", "submitted")) for e in auditlog.events("requisition."))
    assert not [r for r in app.routes if "requisition" in getattr(r, "path", "") and ("send" in r.path or "submit" in r.path)]


def test_draft_endpoints_by_role(fresh_state) -> None:
    seed_and_run()
    d = drafts.drafts(CASE)[0]
    for o, code in [("RJ-CYB-2231", 200), ("RJ-CYB-1102", 200), ("RJ-CYB-3058", 403), ("RJ-LGL-0412", 403), ("RJ-AUD-0207", 403), ("RJ-CYB-2690", 403)]:
        assert c.get(f"/api/cases/{CASE}/requisition-drafts", headers=h(o)).status_code == code, o
    assert c.post(f"/api/cases/{CASE}/requisition-drafts/{d['id']}/dismiss", headers=h("RJ-CYB-1102")).status_code == 403
    assert c.post(f"/api/cases/{CASE}/requisition-drafts/{d['id']}/dismiss", headers=h("RJ-CYB-2417")).json()["status"] == "dismissed"
    assert d["id"] not in [x["id"] for x in drafts.drafts(CASE)]
