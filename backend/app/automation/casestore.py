"""Case store on the unit server: write-once originals, dataset versions and chain of custody.

An original is kept at state/cases/<case>/originals/<sha256>/<file name>, made read-only, and hashed again after the
copy; both hashes go into its custody. A dataset version is the list of imported originals at one moment; every
named query runs on a version through ps03.using().
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import stat
import time
from pathlib import Path
from typing import Any

from .. import state
from ..analytics import ps03

state.add_schema("""
CREATE TABLE IF NOT EXISTS originals (
  case_id TEXT NOT NULL, sha256 TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, path TEXT, status TEXT NOT NULL,
  reason TEXT, duplicate_of TEXT, operator TEXT, req TEXT, rows INTEGER, damaged INTEGER, dataset_version INTEGER, job_id TEXT,
  seen_at REAL NOT NULL, placed_by TEXT NOT NULL, custody TEXT NOT NULL, PRIMARY KEY (case_id, sha256, name, seen_at));
CREATE TABLE IF NOT EXISTS datasets (
  case_id TEXT NOT NULL, version INTEGER NOT NULL, created_at REAL NOT NULL, files TEXT NOT NULL, trigger TEXT NOT NULL, job_id TEXT,
  PRIMARY KEY (case_id, version));
""")

IMPORTED, NEEDS_MAPPING, AMBIGUOUS, DUPLICATE = "imported", "needs_mapping", "ambiguous_dates", "duplicate"
STATUS_TEXT = {IMPORTED: "Imported automatically", NEEDS_MAPPING: "Needs your mapping", AMBIGUOUS: "Needs your mapping: date order", DUPLICATE: "Duplicate"}


def case_dir(case_id: str) -> Path:
    return state.state_dir() / "cases" / case_id


def intake_root() -> Path:
    """backend/data/intake by default (ANIK_INTAKE_DIR overrides)."""
    d = Path(os.environ.get("ANIK_INTAKE_DIR") or state.state_dir().parent / "intake")
    d.mkdir(parents=True, exist_ok=True)
    return d


def intake_dir(case_id: str) -> Path:
    d = intake_root() / case_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def keep_original(case_id: str, src: Path, sha: str) -> Path:
    """Write-once copy. An existing copy is never replaced; the copy is made read-only."""
    dst = case_dir(case_id) / "originals" / sha / src.name
    if not dst.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        tmp = dst.with_suffix(dst.suffix + ".part")
        shutil.copyfile(src, tmp)
        os.replace(tmp, dst)
        os.chmod(dst, stat.S_IRUSR | stat.S_IRGRP)
    return dst


def originals(case_id: str, status: str | None = None) -> list[dict[str, Any]]:
    sql, args = "SELECT * FROM originals WHERE case_id = ?", [case_id]
    if status:
        sql += " AND status = ?"
        args.append(status)
    rows = state.query(sql + " ORDER BY seen_at, name", args)
    for r in rows:
        r["custody"] = json.loads(r["custody"])
        r["status_text"] = ("From the training seed" if r["placed_by"].startswith("training seed") else STATUS_TEXT.get(r["status"], r["status"])) + (
            f" of {r['duplicate_of']}" if r["status"] == DUPLICATE else "")
    return rows


def imported_paths(case_id: str) -> list[Path]:
    return [Path(r["path"]) for r in state.query("SELECT path FROM originals WHERE case_id = ? AND status = ? ORDER BY seen_at, name", (case_id, IMPORTED))]


def latest_version(case_id: str) -> dict[str, Any] | None:
    r = state.one("SELECT * FROM datasets WHERE case_id = ? ORDER BY version DESC LIMIT 1", (case_id,))
    if r:
        r["files"] = json.loads(r["files"])
    return r


def version(case_id: str, v: int) -> dict[str, Any] | None:
    r = state.one("SELECT * FROM datasets WHERE case_id = ? AND version = ?", (case_id, v))
    if r:
        r["files"] = json.loads(r["files"])
    return r


def new_version(case_id: str, trigger: str, job_id: str | None) -> dict[str, Any]:
    """A new dataset version holding every imported original of the case."""
    cur = latest_version(case_id)
    v = (cur["version"] if cur else 0) + 1
    files = [str(p) for p in imported_paths(case_id)]
    state.execute("INSERT INTO datasets (case_id, version, created_at, files, trigger, job_id) VALUES (?,?,?,?,?,?)", (case_id, v, time.time(), json.dumps(files), trigger, job_id))
    return version(case_id, v)  # type: ignore[return-value]


def files_of(case_id: str, v: int) -> list[Path]:
    d = version(case_id, v)
    return [Path(p) for p in d["files"]] if d else []


def using_version(case_id: str, v: int) -> Any:
    """Context manager: every ps03 query inside reads exactly this dataset version."""
    return ps03.using(files_of(case_id, v))


def record(case_id: str, **row: Any) -> None:
    row.setdefault("custody", [])
    row["custody"] = json.dumps(row["custody"], default=str)
    cols = ",".join(row)
    state.execute(f"INSERT INTO originals (case_id,{cols}) VALUES (?,{','.join('?' * len(row))})", (case_id, *row.values()))


def update(case_id: str, sha: str, seen_at: float, **fields: Any) -> None:
    sets = ",".join(f"{k} = ?" for k in fields)
    state.execute(f"UPDATE originals SET {sets} WHERE case_id = ? AND sha256 = ? AND seen_at = ?", (*fields.values(), case_id, sha, seen_at))
