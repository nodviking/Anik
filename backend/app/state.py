"""Local state database for automation: SQLite through the standard library, one file under backend/data/state.

The narrow helpers here (execute, query, one) are the only way the rest of the code touches it, so the store can later
move to the PostgreSQL in compose without changing callers (docs/decisions.md, item 19).
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from pathlib import Path
from typing import Any

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None
_dir: Path | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS audit (n INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, label TEXT NOT NULL, case_id TEXT, on_behalf TEXT NOT NULL, trigger TEXT NOT NULL,
  inputs TEXT NOT NULL, inputs_hash TEXT NOT NULL, key TEXT UNIQUE, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL, timeout_s REAL NOT NULL, run_after REAL NOT NULL, created_at REAL NOT NULL, started_at REAL,
  finished_at REAL, duration_ms INTEGER, output TEXT, outputs_hash TEXT, error TEXT, cancel_requested INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS jobs_due ON jobs(status, run_after);
CREATE INDEX IF NOT EXISTS jobs_case ON jobs(case_id, created_at);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
"""


def state_dir() -> Path:
    return Path(os.environ.get("ANIK_STATE_DIR") or Path(__file__).resolve().parents[1] / "data" / "state")


def conn() -> sqlite3.Connection:
    """One connection per process, shared by threads under a lock. Reopened when ANIK_STATE_DIR changes (tests)."""
    global _conn, _dir
    with _lock:
        d = state_dir()
        if _conn is None or _dir != d:
            d.mkdir(parents=True, exist_ok=True)
            _conn = sqlite3.connect(d / "anik.db", check_same_thread=False, isolation_level=None)
            _conn.row_factory = sqlite3.Row
            _conn.execute("PRAGMA journal_mode=WAL")
            _conn.executescript(SCHEMA)
            for extra in _EXTRA:
                _conn.executescript(extra)
            _dir = d
        return _conn


_EXTRA: list[str] = []


def add_schema(sql: str) -> None:
    """Modules register their tables at import time; applied on the next connection and immediately when open."""
    _EXTRA.append(sql)
    if _conn is not None:
        with _lock:
            _conn.executescript(sql)


def execute(sql: str, args: tuple[Any, ...] | list[Any] = ()) -> sqlite3.Cursor:
    with _lock:
        return conn().execute(sql, args)


def query(sql: str, args: tuple[Any, ...] | list[Any] = ()) -> list[dict[str, Any]]:
    with _lock:
        return [dict(r) for r in conn().execute(sql, args).fetchall()]


def one(sql: str, args: tuple[Any, ...] | list[Any] = ()) -> dict[str, Any] | None:
    rows = query(sql, args)
    return rows[0] if rows else None


def kv_get(k: str, default: Any = None) -> Any:
    r = one("SELECT v FROM kv WHERE k = ?", (k,))
    return json.loads(r["v"]) if r else default


def kv_set(k: str, v: Any) -> None:
    execute("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", (k, json.dumps(v, default=str)))


def reset_for_tests() -> None:
    global _conn, _dir
    with _lock:
        if _conn is not None:
            _conn.close()
        _conn, _dir = None, None
