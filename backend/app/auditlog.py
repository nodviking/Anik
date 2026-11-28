"""Hash chained audit log: h_n = SHA-256(h_(n-1) || event_n). Kept in memory and appended to the state database,
so the chain survives a restart of the unit server and is verified over every event ever written."""

from __future__ import annotations

import hashlib
import json
import threading
import time
from typing import Any

from . import state

AUDIT: list[dict[str, Any]] = []
_lock = threading.Lock()
_loaded_from: object = None


def _load() -> None:
    """Loads the persisted chain once per state directory, before the first write or check."""
    global _loaded_from
    d = state.state_dir()
    if _loaded_from == d:
        return
    AUDIT.clear()
    AUDIT.extend({"body": r["body"], "hash": r["hash"]} for r in state.query("SELECT body, hash FROM audit ORDER BY n"))
    _loaded_from = d


def audit(officer: str, event: str, device: str | None = None, **detail: Any) -> str:
    """Appends one event. The previous hash is read from the database inside a write transaction, so two unit server
    processes on one state file (a restart overlapping the old process, or the desktop app beside a dev server) never
    fork the chain."""
    with _lock, state._lock:
        _load()
        db = state.conn()
        db.execute("BEGIN IMMEDIATE")
        try:
            last = db.execute("SELECT n, hash FROM audit ORDER BY n DESC LIMIT 1").fetchone()
            count = db.execute("SELECT COUNT(*) FROM audit").fetchone()[0]
            if count != len(AUDIT):  # another process wrote since we loaded: read the chain again
                AUDIT[:] = [{"body": r[0], "hash": r[1]} for r in db.execute("SELECT body, hash FROM audit ORDER BY n").fetchall()]
            prev = last[1] if last else "0" * 64
            body = json.dumps({"at": time.time(), "officer": officer, "event": event, "device": device, **detail}, sort_keys=True, default=str)
            h = hashlib.sha256((prev + body).encode()).hexdigest()
            db.execute("INSERT INTO audit (body, hash) VALUES (?, ?)", (body, h))
            db.execute("COMMIT")
        except BaseException:
            db.execute("ROLLBACK")
            raise
        AUDIT.append({"body": body, "hash": h})
        return h


def verify_chain() -> bool:
    """Verifies every event in the database (re-read when another process has written since)."""
    with _lock:
        _load()
        if state.one("SELECT COUNT(*) AS n FROM audit")["n"] != len(AUDIT):  # type: ignore[index]
            AUDIT[:] = [{"body": r["body"], "hash": r["hash"]} for r in state.query("SELECT body, hash FROM audit ORDER BY n")]
        prev = "0" * 64
        for e in AUDIT:
            if hashlib.sha256((prev + e["body"]).encode()).hexdigest() != e["hash"]:
                return False
            prev = e["hash"]
        return True


def events(event_prefix: str = "", limit: int = 200) -> list[dict[str, Any]]:
    with _lock:
        _load()
        out = [json.loads(e["body"]) | {"hash": e["hash"]} for e in AUDIT if json.loads(e["body"])["event"].startswith(event_prefix)]
    return out[-limit:]


def automation_actor(officer_id: str) -> str:
    return f"Automation, on behalf of {officer_id}"
