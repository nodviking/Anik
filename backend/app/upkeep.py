"""Unit server upkeep: the audit chain is checked at start and every night; the state database is backed up every
night (SQLite online backup), and each backup is test-restored: it must open, pass SQLite's integrity check and
hold an audit chain that verifies. Original evidence files are write-once and listed with their SHA-256 in the
backup's manifest, so a restore can prove they are unchanged.

The System health and Backups pages call the same functions (backup_now, backups, test_restore, last_check).
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import sqlite3
import time
from pathlib import Path
from typing import Any

from . import state
from .auditlog import audit, verify_chain

NIGHT_HOUR = 1  # 01:30 IST, when nobody is importing
_last: dict[str, Any] = {"audit_ok": None, "audit_at": None}


def backup_dir() -> Path:
    d = state.state_dir() / "backups"
    d.mkdir(parents=True, exist_ok=True)
    return d


def check_audit() -> bool:
    ok = verify_chain()
    _last.update(audit_ok=ok, audit_at=time.time())
    if not ok:
        audit("Unit server", "audit.chain.broken", None)
    return ok


def last_check() -> dict[str, Any]:
    return dict(_last)


def backup_now(by: str = "Nightly upkeep") -> dict[str, Any]:
    """A consistent copy of the state database (SQLite backup API) and a manifest of the originals' hashes."""
    stamp = time.strftime("%Y%m%d-%H%M%S")
    dst = backup_dir() / f"anik-{stamp}.db"
    with state._lock:
        src = state.conn()
        out = sqlite3.connect(dst)
        try:
            src.backup(out)
        finally:
            out.close()
    originals = [{"case": r["case_id"], "file": r["name"], "sha256": r["sha256"], "path": r["original"]} for r in state.query("SELECT case_id, name, sha256, original FROM v5_files")] \
        if state.one("SELECT name FROM sqlite_master WHERE name = 'v5_files'") else []
    manifest = {"at": time.time(), "by": by, "db": dst.name, "bytes": dst.stat().st_size, "originals": originals}
    (backup_dir() / f"anik-{stamp}.json").write_text(json.dumps(manifest))
    audit(by, "backup.made", None, file=dst.name, bytes=manifest["bytes"], originals=len(originals))
    return {k: v for k, v in manifest.items() if k != "originals"} | {"originals": len(originals)}


def backups() -> list[dict[str, Any]]:
    out = []
    for m in sorted(backup_dir().glob("anik-*.json"), reverse=True):
        try:
            d = json.loads(m.read_text())
        except ValueError:
            continue
        out.append({"name": d["db"], "at": d["at"], "bytes": d["bytes"], "originals": len(d.get("originals", [])), "restore": d.get("restore")})
    return out


def test_restore(name: str | None = None, by: str = "Nightly upkeep") -> dict[str, Any]:
    """Opens a backup read-only, runs SQLite's integrity check, verifies its audit chain, and re-hashes the originals."""
    items = backups()
    if not items:
        raise ValueError("There is no backup yet.")
    name = name or items[0]["name"]
    db = backup_dir() / name
    if not db.is_file() or db.parent != backup_dir():
        raise ValueError("No such backup.")
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    try:
        integrity = con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        rows = con.execute("SELECT body, hash FROM audit ORDER BY n").fetchall()
    finally:
        con.close()
    prev, chain = "0" * 64, True
    for body, h in rows:
        if hashlib.sha256((prev + body).encode()).hexdigest() != h:
            chain = False
            break
        prev = h
    manifest_path = db.with_suffix(".json")
    m = json.loads(manifest_path.read_text())
    bad = 0
    for o in m.get("originals", []):
        p = Path(o["path"])
        if not p.is_file() or _sha(p) != o["sha256"]:
            bad += 1
    result = {"at": time.time(), "integrity": integrity, "audit_chain": chain, "audit_events": len(rows), "originals_changed": bad, "ok": integrity and chain and bad == 0}
    m["restore"] = result
    manifest_path.write_text(json.dumps(m))
    audit(by, "backup.restore_tested", None, file=name, ok=result["ok"])
    return result


def _sha(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def nightly() -> dict[str, Any]:
    out: dict[str, Any] = {"audit_chain": check_audit()}
    out["backup"] = backup_now()
    out["restore"] = test_restore()
    state.kv_set("last_nightly", {"at": time.time(), **out})
    for old in sorted(backup_dir().glob("anik-*.db"))[:-14]:  # two weeks kept
        old.unlink(missing_ok=True)
        old.with_suffix(".json").unlink(missing_ok=True)
    return out


async def loop() -> None:
    await asyncio.to_thread(check_audit)
    done_day = None
    while True:
        now = time.localtime()
        if now.tm_hour == NIGHT_HOUR and now.tm_min >= 30 and done_day != now.tm_yday:
            done_day = now.tm_yday
            try:
                await asyncio.to_thread(nightly)
            except Exception as e:  # noqa: BLE001  the next night tries again; the failure is in the audit log
                audit("Unit server", "nightly.failed", None, error=type(e).__name__)
        await asyncio.sleep(60)
