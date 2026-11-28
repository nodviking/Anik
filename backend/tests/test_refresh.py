"""Case refresh and What changed: every line cites query, version and rows, and passes the validator."""

import os
import shutil
import time
from pathlib import Path

from app import auditlog
from app.analytics import ps03
from app.automation import casestore as cs
from app.automation import intake, items, load_all, refresh
from app.jobs import runner

load_all()
CASE = "CR-2026-0214"
IMEI_FILE = next(Path(p) for p in ps03.default_files() if "86617960298290" in p)


def drop(src: Path) -> None:
    dst = cs.intake_dir(CASE) / src.name
    shutil.copyfile(src, dst)
    old = time.time() - 5
    os.utime(dst, (old, old))


def test_refresh_on_seed_then_what_changed_after_intake(fresh_state) -> None:
    intake.seed_training(CASE, hold_back=(IMEI_FILE.name,))
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    s1 = refresh.latest(CASE)
    assert s1["version"] == 1 and s1["lines"] and not s1["rejected"]
    assert all(ln["query"].endswith(" v1") and ln["dataset_version"] == 1 for ln in s1["lines"])
    assert not any(ln["kind"] == "device" and "SIM 7023849156 in the handset" in ln["text"] for ln in s1["lines"])  # the IMEI-wise file is held back

    drop(IMEI_FILE)
    intake.poll()
    runner.run_due()
    s2 = refresh.latest(CASE)
    assert s2["version"] == 2 and not s2["rejected"]
    new_sim = [ln for ln in s2["lines"] if ln["kind"] == "device" and "7023849156" in ln["text"]]
    assert new_sim and "S6" in new_sim[0]["text"] and new_sim[0]["sources"]
    assert all(ln["sources"] for ln in s2["lines"] if ln["kind"] != "crosscase")
    # one Inbox item per member per refresh, to the lead IO, co-investigator and analyst
    for o in ("RJ-CYB-2231", "RJ-CYB-2417", "RJ-CYB-3058"):
        ks = [i for i in items.for_officer(o, kind="refresh.changed")]
        assert len(ks) == 2 and "version 2" in ks[0]["title"]
    assert not items.for_officer("RJ-LGL-0412", kind="refresh.changed")  # the legal reviewer is not sent analysis
    assert any(e["event"] == "case.refreshed" for e in auditlog.events("case."))


def test_validator_drops_a_line_with_an_invented_figure() -> None:
    rows = [{"number": "9772650381", "records": 110, "sources": ["f.csv : 3"]}]
    ok, bad = refresh.validate_lines([{"kind": "x", "text": "9772650381 has 999 records.", "query": "common_contacts v1", "dataset_version": 2, "sources": ["f.csv : 3"], "rows": rows}], 2, 1)
    assert not ok and bad and "999" in bad[0]["errors"][0]
    ok, bad = refresh.validate_lines([{"kind": "x", "text": "9772650381 is the culprit with 110 records.", "query": "q v1", "dataset_version": 2, "sources": ["f.csv : 3"], "rows": rows}], 2, 1)
    assert not ok  # guilt word


def test_paused_case_skips_refresh(fresh_state) -> None:
    from app.automation import settings
    intake.seed_training(CASE)
    settings.set_case(CASE, "refresh", False, "RJ-CYB-2231")
    j = intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")[0]
    runner.run_due()
    assert runner.get(j)["status"] == "skipped" and refresh.latest(CASE) is None
