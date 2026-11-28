"""Scheduled jobs: nightly at 01:30 IST and the digest at 09:00 IST, once a day; nightly results and alerts; digest
contents and the Preferences switch."""

import os
import stat
import time
from datetime import UTC, datetime
from pathlib import Path

from app import state
from app.auth.officers import get
from app.automation import casestore as cs
from app.automation import intake, items, load_all, schedule, settings, watchlist
from app.jobs import runner

load_all()
CASE = "CR-2026-0214"


def at_ist(h: int, m: int) -> float:
    return datetime(2026, 11, 28, h, m, tzinfo=UTC).timestamp() - 5.5 * 3600


def test_due_once_a_day_in_ist(fresh_state) -> None:
    assert schedule.due((1, 30), None, at_ist(1, 29)) is None
    assert schedule.due((1, 30), None, at_ist(1, 30)) == "28-11-2026"
    assert schedule.due((1, 30), "28-11-2026", at_ist(5, 0)) is None
    ids = schedule.tick(at_ist(9, 5))
    assert len(ids) == 2 and schedule.tick(at_ist(9, 6)) == []  # nightly and digest, each once


def test_nightly_runs_every_check_and_reports_to_system_health(fresh_state) -> None:
    intake.seed_training(CASE)
    watchlist.add(get("RJ-CYB-2231"), CASE, "number", "9772650381", "Hub", 1)
    state.execute("UPDATE watchlist SET expires_at = ?", (time.time() - 10,))
    j = runner.enqueue("unit.nightly", on_behalf="AUTOMATION", trigger="test")
    runner.run_due()
    r = runner.get(j["id"])
    assert r["status"] == "done", r["error"]
    n = state.kv_get("last_nightly")["results"]
    assert n["audit_chain"]["ok"] and n["hash_recheck"]["ok"] and n["hash_recheck"]["checked"] == 29
    assert n["watchlist_expiry"]["expired"] == 1 and n["ai_evaluation"]["ok"] and n["stale_refresh"]["queued"] == 2  # a refresh and a watchlist check
    assert not items.for_officer("RJ-CYB-1102", kind="hash.mismatch")


def test_nightly_mismatch_alerts_supervisors_and_admin_without_case_data(fresh_state) -> None:
    intake.seed_training(CASE)
    p = Path(cs.originals(CASE)[3]["path"])
    os.chmod(p, stat.S_IWUSR | stat.S_IRUSR)
    p.write_bytes(p.read_bytes() + b"x")
    runner.enqueue("unit.nightly", on_behalf="AUTOMATION", trigger="test")
    runner.run_due()
    sv = items.for_officer("RJ-CYB-1102", kind="hash.mismatch")
    ad = items.for_officer("RJ-CYB-2690", kind="hash.mismatch")
    assert sv and p.name in sv[0]["title"] and ad and p.name not in ad[0]["title"] and CASE not in ad[0]["title"]


def test_digest_lists_what_automation_did_and_respects_the_switch(fresh_state) -> None:
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    settings.set_pref("RJ-CYB-3058", "digest", "off")
    runner.enqueue("unit.digest", on_behalf="AUTOMATION", trigger="test")
    runner.run_due()
    d = items.for_officer("RJ-CYB-2231", kind="digest")
    assert d and "refreshes" in d[0]["title"] and "drafted requisitions waiting" in d[0]["title"]
    assert not items.for_officer("RJ-CYB-3058", kind="digest")  # switched off in Preferences
    assert not items.for_officer("RJ-CYB-2690", kind="digest")  # administrators get no case digest
