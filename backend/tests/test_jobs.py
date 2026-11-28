"""Job runner: retry with backoff, time limit, idempotency, cancel, crash while running, restart picks up the queue,
and the audit chain still verifies after 1,000 jobs."""

import json
import threading
import time

import pytest

from app import auditlog, state
from app.automation import load_all
from app.jobs import runner

load_all()
CALLS: dict[str, int] = {}


@runner.register("flaky", "Fails twice, then works", timeout_s=5, max_attempts=3)
def _flaky(ctx: runner.JobCtx) -> dict:
    CALLS[ctx.job["id"]] = CALLS.get(ctx.job["id"], 0) + 1
    if CALLS[ctx.job["id"]] < 3:
        raise RuntimeError("not yet")
    return {"calls": CALLS[ctx.job["id"]]}


@runner.register("always_fails", "Always fails", timeout_s=5, max_attempts=2)
def _bad(ctx: runner.JobCtx) -> dict:
    raise ValueError("broken input")


@runner.register("slow", "Runs past its limit", timeout_s=0.3, max_attempts=1)
def _slow(ctx: runner.JobCtx) -> dict:
    t = time.time()
    while time.time() - t < 3 and not ctx.cancelled():
        time.sleep(0.01)
    return {"finished": True}


@pytest.fixture(autouse=True)
def fresh(tmp_path, monkeypatch):
    monkeypatch.setenv("ANIK_STATE_DIR", str(tmp_path))
    monkeypatch.setattr(runner, "BACKOFF_S", 0.0)
    state.reset_for_tests()
    yield
    state.reset_for_tests()


def test_runs_a_job_as_the_officer() -> None:
    j = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="test", inputs={"echo": "hi"})
    assert j["status"] == "queued"
    runner.run_due()
    j = runner.get(j["id"])
    assert j["status"] == "done" and json.loads(j["output"]) == {"ok": True, "echo": "hi"}
    ev = [e for e in auditlog.events("job.") if e.get("job") == j["id"]]
    assert [e["event"] for e in ev] == ["job.queued", "job.started", "job.done"]
    assert all(e["officer"] == "Automation, on behalf of RJ-CYB-2231" for e in ev)


def test_retry_with_backoff_then_success() -> None:
    j = runner.enqueue("flaky", on_behalf="RJ-CYB-2231", trigger="test")
    runner.run_due()
    j = runner.get(j["id"])
    assert j["status"] == "done" and j["attempts"] == 3
    assert sum(1 for e in auditlog.events("job.retry") if e["job"] == j["id"]) == 2


def test_backoff_delays_the_next_attempt(monkeypatch) -> None:
    monkeypatch.setattr(runner, "BACKOFF_S", 60.0)
    j = runner.enqueue("always_fails", on_behalf="RJ-CYB-2231", trigger="test")
    runner.run_due()
    j = runner.get(j["id"])
    assert j["status"] == "queued" and j["run_after"] > time.time() + 50


def test_gives_up_after_max_attempts() -> None:
    j = runner.enqueue("always_fails", on_behalf="RJ-CYB-2231", trigger="test")
    runner.run_due()
    j = runner.get(j["id"])
    assert j["status"] == "failed" and j["attempts"] == 2 and "broken input" in j["error"]


def test_time_limit_stops_the_job() -> None:
    j = runner.enqueue("slow", on_behalf="RJ-CYB-2231", trigger="test")
    t = time.time()
    runner.run_due()
    j = runner.get(j["id"])
    assert time.time() - t < 2 and j["status"] == "failed" and "time limit" in j["error"]


def test_idempotency_key_never_runs_the_same_work_twice() -> None:
    a = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="intake", key="refresh:CR-2026-0214:v3")
    runner.run_due()
    b = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="intake", key="refresh:CR-2026-0214:v3")
    assert a["id"] == b["id"] and runner.get(b["id"])["status"] == "done"
    assert len(runner.list_jobs()) == 1


def test_failed_key_can_be_queued_again() -> None:
    a = runner.enqueue("always_fails", on_behalf="RJ-CYB-2231", trigger="t", key="k1")
    runner.run_due()
    b = runner.enqueue("always_fails", on_behalf="RJ-CYB-2231", trigger="t", key="k1")
    assert a["id"] != b["id"] and runner.get(a["id"])["status"] == "failed"


def test_cancel_queued_and_running() -> None:
    q = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="t", delay_s=60)
    assert runner.cancel(q["id"], "RJ-CYB-2231")["status"] == "cancelled"
    r = runner.enqueue("sleep", on_behalf="RJ-CYB-2231", trigger="t", inputs={"s": 3})
    th = threading.Thread(target=runner.run_due)
    th.start()
    time.sleep(0.3)
    runner.cancel(r["id"], "RJ-CYB-2231")
    th.join(5)
    assert runner.get(r["id"])["status"] == "cancelled"


def test_crash_while_running_is_recovered_on_restart() -> None:
    j = runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="t")
    runner.claim()  # the process dies here, leaving the job running
    assert runner.get(j["id"])["status"] == "running"
    state.reset_for_tests()  # restart: a new connection to the same file
    assert runner.recover() == 1
    runner.run_due()
    assert runner.get(j["id"])["status"] == "done"


def test_restart_picks_up_queued_jobs() -> None:
    ids = [runner.enqueue("noop", on_behalf="RJ-CYB-2231", trigger="t")["id"] for _ in range(3)]
    state.reset_for_tests()
    runner.run_due()
    assert all(runner.get(i)["status"] == "done" for i in ids)


def test_audit_chain_verifies_after_1000_jobs_and_a_restart() -> None:
    for i in range(1000):
        runner.enqueue("noop", on_behalf="RJ-CYB-3058", trigger="load", inputs={"i": i})
    assert runner.run_due(max_jobs=2000) == 1000
    assert auditlog.verify_chain()
    n = len(auditlog.AUDIT)
    assert n >= 3000
    state.reset_for_tests()
    auditlog._loaded_from = None  # a fresh process reads the chain back from disk
    assert auditlog.verify_chain() and len(auditlog.AUDIT) == n
    state.execute("UPDATE audit SET body = replace(body, 'load', 'edit') WHERE n = 500")
    auditlog._loaded_from = None
    assert not auditlog.verify_chain()


def test_unknown_officer_fails_cleanly() -> None:
    j = runner.enqueue("noop", on_behalf="NOBODY", trigger="t")
    runner.run_due()
    assert runner.get(j["id"])["status"] == "failed"


def test_two_processes_on_one_state_file_never_fork_the_chain() -> None:
    """A second writer (simulated by a separate connection) appends between our events; the chain still verifies."""
    import hashlib
    import json as _j
    import sqlite3

    auditlog.audit("RJ-CYB-2231", "test.one")
    other = sqlite3.connect(state.state_dir() / "anik.db", isolation_level=None)
    prev = other.execute("SELECT hash FROM audit ORDER BY n DESC LIMIT 1").fetchone()[0]
    body = _j.dumps({"event": "test.other_process", "officer": "x"}, sort_keys=True)
    other.execute("INSERT INTO audit (body, hash) VALUES (?, ?)", (body, hashlib.sha256((prev + body).encode()).hexdigest()))
    other.close()
    auditlog.audit("RJ-CYB-2231", "test.two")  # this process has not seen the other write in memory
    assert auditlog.verify_chain()
    assert [_j.loads(e["body"])["event"] for e in auditlog.AUDIT][-3:] == ["test.one", "test.other_process", "test.two"]
