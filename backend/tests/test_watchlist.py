"""Watchlists: add with reason and expiry, hits in member cases with citations, hits in other cases with no case data,
supervisor expiry, nightly expiry, audit."""

import os
import shutil
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import auditlog
from app.analytics import ps03
from app.auth.officers import get
from app.automation import casestore as cs
from app.automation import intake, items, load_all, watchlist
from app.jobs import runner
from app.main import SESSION_TOKEN, app

load_all()
CASE, OTHER = "CR-2026-0214", "CR-2026-0131"  # the co-investigator RJ-CYB-2417 is not a member of OTHER
AIRTEL = next(Path(p) for p in ps03.default_files() if p.endswith("9667204418_1.csv"))
c = TestClient(app)


def h(o: str) -> dict:
    return {"X-Officer-Id": o, "X-Anik-Token": SESSION_TOKEN}


def drop(case: str, src: Path) -> None:
    dst = cs.intake_dir(case) / src.name
    shutil.copyfile(src, dst)
    old = time.time() - 5
    os.utime(dst, (old, old))


def test_add_needs_reason_expiry_and_membership(fresh_state) -> None:
    io = get("RJ-CYB-2231")
    with pytest.raises(ValueError):
        watchlist.add(io, CASE, "number", "9772650381", "  ", 30)
    with pytest.raises(ValueError):
        watchlist.add(io, CASE, "number", "9772650381", "hub", 0)
    with pytest.raises(ValueError):
        watchlist.add(io, CASE, "imei", "123", "bad", 30)
    with pytest.raises(PermissionError):
        watchlist.add(get("RJ-CYB-2417"), OTHER, "number", "9772650381", "not my case", 30)
    e = watchlist.add(io, CASE, "number", "+91 97726 50381", "Hub linked to all six subjects", 30)
    assert e["value"] == "9772650381" and e["owner"] == "RJ-CYB-2231"
    assert any(x["event"] == "watchlist.added" for x in auditlog.events("watchlist."))


def test_hit_in_member_case_has_citations_non_member_gets_nothing(fresh_state) -> None:
    watchlist.add(get("RJ-CYB-2417"), CASE, "number", "9772650381", "Hub", 30)  # the co-investigator watches in CASE
    drop(OTHER, AIRTEL)  # a new version in OTHER contains the hub
    intake.poll()
    runner.run_due()
    io = [i for i in items.for_officer("RJ-CYB-2231", kind="watchlist.hit")]  # lead IO of CASE, member of OTHER
    assert io and io[0]["case_id"] == OTHER and io[0]["body"]["sources"] and "appears in" in io[0]["title"]
    co = items.for_officer("RJ-CYB-2417", kind="watchlist.hit")  # owner, not a member of OTHER
    assert co and co[0]["case_id"] is None and watchlist.NOT_MEMBER in co[0]["title"] and OTHER not in co[0]["title"]
    assert "sources" not in co[0]["body"] and co[0]["job_id"] is None and co[0]["href"] is None
    # the entry as the co-investigator sees it: the hit, without the other case
    seen = c.get(f"/api/watchlist?case={CASE}", headers=h("RJ-CYB-2417")).json()
    assert seen[0]["hits"][0]["case_id"] is None and seen[0]["hits"][0]["note"] == watchlist.NOT_MEMBER
    assert any(x["event"] == "watchlist.hit" for x in auditlog.events("watchlist."))


def test_same_version_never_alerts_twice(fresh_state) -> None:
    watchlist.add(get("RJ-CYB-2231"), CASE, "number", "9772650381", "Hub", 30)
    drop(CASE, AIRTEL)
    intake.poll()
    runner.run_due()
    runner.rerun(runner.list_jobs(types=["watchlist.check"])[0]["id"], "RJ-CYB-2231")
    runner.run_due()
    assert len(items.for_officer("RJ-CYB-2231", kind="watchlist.hit")) == 1


def test_supervisor_sees_and_expires_unit_entries(fresh_state) -> None:
    e = watchlist.add(get("RJ-CYB-2231"), CASE, "number", "9772650381", "Hub", 30)
    assert [x["id"] for x in c.get("/api/watchlist", headers=h("RJ-CYB-1102")).json()] == [e["id"]]
    assert c.post(f"/api/watchlist/{e['id']}/expire", headers=h("RJ-CYB-3058")).status_code == 403  # analyst, not the owner
    assert c.post(f"/api/watchlist/{e['id']}/expire", headers=h("RJ-CYB-1102")).json()["status"] == "expired"
    assert c.get("/api/watchlist", headers=h("RJ-CYB-2690")).status_code == 403  # administrator: no case data
    assert c.get("/api/watchlist", headers=h("RJ-AUD-0207")).status_code == 403


def test_nightly_expiry(fresh_state) -> None:
    e = watchlist.add(get("RJ-CYB-2231"), CASE, "imei", "866179602982907", "Old handset of S6", 1)
    assert watchlist.expire_due(time.time() + 2 * 86400) == [e["id"]]
    assert watchlist.get(e["id"])["status"] == "expired" and watchlist.get(e["id"])["expired_by"] == "Automation"


def test_add_by_role_through_the_api(fresh_state) -> None:
    body = {"case_id": CASE, "kind": "number", "value": "8107354926", "reason": "Followed S1", "expires_in_days": 14}
    for o, code in [("RJ-CYB-3058", 200), ("RJ-LGL-0412", 403), ("RJ-AUD-0207", 403), ("RJ-CYB-2690", 403)]:
        r = c.post("/api/watchlist", json={**body, "value": "8107354926" if code != 200 else "9351780264"}, headers=h(o))
        assert r.status_code == code, (o, r.text)
