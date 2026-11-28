"""Durable job runner for automation.

Job types are registered by name. A job runs as "Automation, on behalf of <officer>", with exactly that officer's
roles and case membership. Every start, result, skip, failure, retry and cancel is written to the audit chain.

The interface callers use is small on purpose (register, enqueue, get, list_jobs, cancel, rerun, run_due), so the
store can move to the PostgreSQL job queue in compose without changing them (docs/decisions.md, item 19).
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import json
import threading
import time
import traceback
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from .. import state
from ..auditlog import audit, automation_actor
from ..auth import officers
from ..auth.permissions import Officer

QUEUED, RUNNING, DONE, FAILED, CANCELLED, SKIPPED = "queued", "running", "done", "failed", "cancelled", "skipped"
FINAL = {DONE, FAILED, CANCELLED, SKIPPED}
BACKOFF_S = 2.0  # retry n waits BACKOFF_S * 2**(n-1); tests set it to 0


class Skip(Exception):  # noqa: N818  (a control signal, not an error)
    """Raised by a job that has nothing to do (for example automation paused for the case). Recorded as skipped."""


@dataclass
class JobType:
    name: str
    label: str
    fn: Callable[[JobCtx], dict[str, Any]]
    timeout_s: float = 120.0
    max_attempts: int = 3


@dataclass
class JobCtx:
    job: dict[str, Any]
    officer: Officer
    _cancel: threading.Event = field(default_factory=threading.Event)

    @property
    def inputs(self) -> dict[str, Any]:
        out: dict[str, Any] = json.loads(self.job["inputs"])
        return out

    @property
    def case_id(self) -> str | None:
        cid: str | None = self.job["case_id"]
        return cid

    def cancelled(self) -> bool:
        if not self._cancel.is_set():
            r = state.one("SELECT cancel_requested FROM jobs WHERE id = ?", (self.job["id"],))
            if r and r["cancel_requested"]:
                self._cancel.set()
        return self._cancel.is_set()

    def actor(self) -> str:
        return automation_actor(self.officer.id)


TYPES: dict[str, JobType] = {}
_pool = concurrent.futures.ThreadPoolExecutor(max_workers=4, thread_name_prefix="anik-job")
_run_lock = threading.Lock()


def register(name: str, label: str, timeout_s: float = 120.0, max_attempts: int = 3) -> Callable[[Callable[[JobCtx], dict[str, Any]]], Callable[[JobCtx], dict[str, Any]]]:
    def deco(fn: Callable[[JobCtx], dict[str, Any]]) -> Callable[[JobCtx], dict[str, Any]]:
        TYPES[name] = JobType(name, label, fn, timeout_s, max_attempts)
        return fn
    return deco


def _hash(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()


def _next_id() -> str:
    n = state.kv_get("job_seq", 0) + 1
    state.kv_set("job_seq", n)
    return f"J-{n:06d}"


def enqueue(type_: str, *, on_behalf: str, trigger: str, case_id: str | None = None, inputs: dict[str, Any] | None = None, key: str | None = None,
            delay_s: float = 0.0) -> dict[str, Any]:
    """Queues a job. With an idempotency key, the same key returns the existing job (unless it failed or was cancelled,
    in which case a fresh attempt is queued under a suffixed key)."""
    if type_ not in TYPES:
        raise KeyError(f"Unknown job type {type_}.")
    jt = TYPES[type_]
    inputs = inputs or {}
    with _run_lock:
        if key:
            ex = state.one("SELECT * FROM jobs WHERE key = ?", (key,))
            if ex and ex["status"] not in (FAILED, CANCELLED):
                return ex
            if ex:  # keep the failed record; the new attempt gets its own key
                state.execute("UPDATE jobs SET key = ? WHERE id = ?", (f"{key}#{ex['id']}", ex["id"]))
        jid = _next_id()
        now = time.time()
        state.execute(
            "INSERT INTO jobs (id, type, label, case_id, on_behalf, trigger, inputs, inputs_hash, key, status, max_attempts, timeout_s, run_after, created_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (jid, type_, jt.label, case_id, on_behalf, trigger, json.dumps(inputs, default=str), _hash(inputs), key, QUEUED, jt.max_attempts, jt.timeout_s, now + delay_s, now))
    audit(automation_actor(on_behalf), "job.queued", None, job=jid, type=type_, case=case_id, trigger=trigger, inputs_hash=_hash(inputs), key=key)
    return get(jid)  # type: ignore[return-value]


def get(job_id: str) -> dict[str, Any] | None:
    return state.one("SELECT * FROM jobs WHERE id = ?", (job_id,))


def list_jobs(case_id: str | None = None, status: str | None = None, limit: int = 50, types: list[str] | None = None) -> list[dict[str, Any]]:
    sql, args = "SELECT * FROM jobs WHERE 1=1", []
    if case_id:
        sql += " AND case_id = ?"
        args.append(case_id)
    if status:
        sql += " AND status = ?"
        args.append(status)
    if types:
        sql += f" AND type IN ({','.join('?' * len(types))})"
        args += types
    return state.query(sql + " ORDER BY created_at DESC, id DESC LIMIT ?", [*args, limit])


def cancel(job_id: str, by: str) -> dict[str, Any]:
    j = get(job_id)
    if not j:
        raise KeyError(f"No job {job_id}.")
    if j["status"] == QUEUED:
        state.execute("UPDATE jobs SET status = ?, finished_at = ?, cancel_requested = 1 WHERE id = ?", (CANCELLED, time.time(), job_id))
        audit(by, "job.cancelled", None, job=job_id, type=j["type"], case=j["case_id"], while_="queued")
    elif j["status"] == RUNNING:
        state.execute("UPDATE jobs SET cancel_requested = 1 WHERE id = ?", (job_id,))
        audit(by, "job.cancel_requested", None, job=job_id, type=j["type"], case=j["case_id"])
    return get(job_id)  # type: ignore[return-value]


def rerun(job_id: str, by: str) -> dict[str, Any]:
    j = get(job_id)
    if not j:
        raise KeyError(f"No job {job_id}.")
    audit(by, "job.rerun", None, job=job_id, type=j["type"], case=j["case_id"])
    return enqueue(j["type"], on_behalf=j["on_behalf"], trigger=f"re-run of {job_id} by {by}", case_id=j["case_id"], inputs=json.loads(j["inputs"]))


def recover() -> int:
    """After a crash or restart: jobs left running go back to the queue (their attempt counts are kept)."""
    rows = state.query("SELECT id, type, case_id, on_behalf FROM jobs WHERE status = ?", (RUNNING,))
    for r in rows:
        state.execute("UPDATE jobs SET status = ?, run_after = ? WHERE id = ?", (QUEUED, time.time(), r["id"]))
        audit(automation_actor(r["on_behalf"]), "job.recovered", None, job=r["id"], type=r["type"], case=r["case_id"])
    return len(rows)


def _finish(j: dict[str, Any], status: str, started: float, output: dict[str, Any] | None = None, error: str | None = None) -> None:
    out = json.dumps(output, default=str) if output is not None else None
    oh = _hash(output) if output is not None else None
    state.execute("UPDATE jobs SET status = ?, finished_at = ?, duration_ms = ?, output = ?, outputs_hash = ?, error = ? WHERE id = ?",
                  (status, time.time(), round((time.time() - started) * 1000), out, oh, error, j["id"]))
    ev = {DONE: "job.done", SKIPPED: "job.skipped", CANCELLED: "job.cancelled", FAILED: "job.failed"}[status]
    audit(automation_actor(j["on_behalf"]), ev, None, job=j["id"], type=j["type"], case=j["case_id"], outputs_hash=oh, error=(error or "")[:300] or None,
          ms=round((time.time() - started) * 1000))


def run_job(j: dict[str, Any]) -> str:
    """Runs one attempt of a claimed job with its time limit. Returns the resulting status."""
    jt = TYPES.get(j["type"])
    started = time.time()
    if jt is None:
        _finish(j, FAILED, started, error=f"Unknown job type {j['type']}.")
        return FAILED
    try:
        off = officers.get(j["on_behalf"])
    except KeyError:
        _finish(j, FAILED, started, error=f"Unknown officer {j['on_behalf']}.")
        return FAILED
    ctx = JobCtx(j, off)
    audit(ctx.actor(), "job.started", None, job=j["id"], type=j["type"], case=j["case_id"], attempt=j["attempts"], trigger=j["trigger"], inputs_hash=j["inputs_hash"])
    fut = _pool.submit(jt.fn, ctx)
    try:
        out = fut.result(timeout=j["timeout_s"])
    except concurrent.futures.TimeoutError:
        ctx._cancel.set()  # the worker thread sees cancelled() and stops at its next check
        return _failed_attempt(j, started, f"Stopped after the time limit of {j['timeout_s']:g} seconds.")
    except Skip as e:
        _finish(j, SKIPPED, started, output={"reason": str(e)})
        return SKIPPED
    except Exception as e:  # noqa: BLE001  (any failure of a job is recorded, never raised into the worker)
        return _failed_attempt(j, started, f"{type(e).__name__}: {e}", traceback.format_exc(limit=3))
    if ctx.cancelled():
        _finish(j, CANCELLED, started, output=out)
        return CANCELLED
    _finish(j, DONE, started, output=out)
    return DONE


def _failed_attempt(j: dict[str, Any], started: float, error: str, tb: str = "") -> str:
    attempts = j["attempts"]
    if attempts < j["max_attempts"] and not state.one("SELECT cancel_requested FROM jobs WHERE id = ?", (j["id"],))["cancel_requested"]:  # type: ignore[index]
        wait = BACKOFF_S * 2 ** (attempts - 1)
        state.execute("UPDATE jobs SET status = ?, run_after = ?, error = ? WHERE id = ?", (QUEUED, time.time() + wait, error, j["id"]))
        audit(automation_actor(j["on_behalf"]), "job.retry", None, job=j["id"], type=j["type"], case=j["case_id"], attempt=attempts, wait_s=wait, error=error[:300])
        return QUEUED
    _finish(j, FAILED, started, error=(error + ("\n" + tb if tb else ""))[:2000])
    return FAILED


def claim() -> dict[str, Any] | None:
    """Takes the oldest due job and marks it running (one attempt more)."""
    with _run_lock:
        j = state.one("SELECT * FROM jobs WHERE status = ? AND run_after <= ? ORDER BY run_after, created_at, id LIMIT 1", (QUEUED, time.time()))
        if not j:
            return None
        state.execute("UPDATE jobs SET status = ?, attempts = attempts + 1, started_at = ? WHERE id = ?", (RUNNING, time.time(), j["id"]))
        return get(j["id"])


def run_due(max_jobs: int = 50) -> int:
    """Runs due jobs one after another until none is due (or max_jobs ran). Used by the worker and by tests."""
    n = 0
    while n < max_jobs:
        j = claim()
        if not j:
            break
        run_job(j)
        n += 1
    state.kv_set("runner_last_tick", time.time())
    return n


def status() -> dict[str, Any]:
    counts = {r["status"]: r["n"] for r in state.query("SELECT status, COUNT(*) AS n FROM jobs GROUP BY status")}
    last_tick = state.kv_get("runner_last_tick")
    return {"running": bool(last_tick and time.time() - last_tick < 30), "last_tick": last_tick, "queued": counts.get(QUEUED, 0), "in_progress": counts.get(RUNNING, 0),
            "counts": counts, "failures": state.query("SELECT id, type, label, case_id, finished_at, error FROM jobs WHERE status = ? ORDER BY finished_at DESC LIMIT 5", (FAILED,)),
            "last_nightly": state.kv_get("last_nightly"), "last_digest": state.kv_get("last_digest"), "types": {k: v.label for k, v in TYPES.items()}}
