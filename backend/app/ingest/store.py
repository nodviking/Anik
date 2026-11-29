"""Unit-server store for v5 imports: cases created on the unit server, their members, resumable uploads, imported
files (with layout, quality report and Parquet path), case subjects and officers' saved column mappings.

Originals are kept write-once under <case>/v5/originals; normalised rows under <case>/v5/parquet, one Parquet file
per evidence file. The SQLite helpers in state.py are the only way in, as for the rest of automation.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import threading
import time
from pathlib import Path
from typing import Any

from .. import state
from ..auditlog import audit
from . import detect, engine
from .layouts import IPDR, Detected

state.add_schema("""
CREATE TABLE IF NOT EXISTS v5_cases (id TEXT PRIMARY KEY, title TEXT NOT NULL, created_by TEXT NOT NULL, created_at REAL NOT NULL, body TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS v5_members (case_id TEXT NOT NULL, officer TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (case_id, officer));
CREATE TABLE IF NOT EXISTS v5_uploads (id TEXT PRIMARY KEY, case_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, chunk INTEGER NOT NULL,
  sha_client TEXT NOT NULL, received TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL, file_id TEXT, created_by TEXT NOT NULL, created_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS v5_files (id TEXT PRIMARY KEY, case_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  operator TEXT, layout TEXT, label TEXT, family TEXT, kind TEXT, request TEXT, status TEXT NOT NULL, reason TEXT, header TEXT, header_line INTEGER,
  meta TEXT, quality TEXT, preview TEXT, progress TEXT, original TEXT NOT NULL, parquet TEXT, candidates TEXT, created_by TEXT NOT NULL,
  created_at REAL NOT NULL, finished_at REAL, excluded INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS v5_files_case ON v5_files(case_id, created_at);
CREATE TABLE IF NOT EXISTS v5_subjects (case_id TEXT NOT NULL, value TEXT NOT NULL, kind TEXT NOT NULL, label TEXT, source TEXT NOT NULL, file_id TEXT,
  PRIMARY KEY (case_id, value));
CREATE TABLE IF NOT EXISTS v5_mappings (key TEXT PRIMARY KEY, body TEXT NOT NULL, by TEXT NOT NULL, at REAL NOT NULL);
""")

MAX_BYTES = int(float(os.environ.get("ANIK_MAX_UPLOAD_GB", "5")) * 1024**3)
CHUNK = 8 * 1024 * 1024
JSON_COLS = ("header", "meta", "quality", "preview", "progress", "candidates", "provenance")
_parse_slots = threading.Semaphore(int(os.environ.get("ANIK_PARSE_SLOTS", "2")))
_hashers: dict[str, Any] = {}
_hash_lock = threading.Lock()


def sha256_file(p: Path) -> str:
    import hashlib
    h = hashlib.sha256()
    with p.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


_migrated: set[str] = set()


def _migrate() -> None:
    """Columns added after the first v5 release: provenance (who sent the file, when it was received) and source
    (the file the engine reads: the original, or the CSV made from an Excel workbook)."""
    key = str(state.state_dir())
    if key in _migrated:
        return
    have = {r["name"] for r in state.query("PRAGMA table_info(v5_files)")}
    for col in ("provenance", "source"):
        if col not in have:
            state.execute(f"ALTER TABLE v5_files ADD COLUMN {col} TEXT")
    _migrated.add(key)


def root(case_id: str) -> Path:
    p = state.state_dir() / "cases" / case_id / "v5"
    p.mkdir(parents=True, exist_ok=True)
    return p


def safe_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._ ()-]", "_", name).strip(". ")[:180] or "file"


def _row(r: dict[str, Any] | None) -> dict[str, Any] | None:
    if r is None:
        return None
    for k in JSON_COLS:
        if k in r and isinstance(r[k], str):
            r[k] = json.loads(r[k])
    return r


# Cases and members ------------------------------------------------------------------------------------------------

def create_case(case_id: str, title: str, by: str, body: dict[str, Any]) -> dict[str, Any]:
    if state.one("SELECT id FROM v5_cases WHERE id = ?", (case_id,)):
        raise ValueError("A case with this number already exists on the unit server.")
    state.execute("INSERT INTO v5_cases (id, title, created_by, created_at, body) VALUES (?, ?, ?, ?, ?)", (case_id, title, by, time.time(), json.dumps(body)))
    state.execute("INSERT OR REPLACE INTO v5_members (case_id, officer, role) VALUES (?, ?, ?)", (case_id, by, "Lead IO"))
    for oid, role in body.get("members", []):
        if oid != by:
            state.execute("INSERT OR REPLACE INTO v5_members (case_id, officer, role) VALUES (?, ?, ?)", (case_id, oid, role))
    audit(by, "case.created", None, case=case_id)
    return {"id": case_id, "title": title}


def cases() -> list[dict[str, Any]]:
    return [{**r, "body": json.loads(r["body"])} for r in state.query("SELECT * FROM v5_cases ORDER BY created_at")]


def member_cases(officer_id: str) -> set[str]:
    return {r["case_id"] for r in state.query("SELECT case_id FROM v5_members WHERE officer = ?", (officer_id,))}


def members(case_id: str) -> list[list[str]]:
    return [[r["officer"], r["role"]] for r in state.query("SELECT officer, role FROM v5_members WHERE case_id = ?", (case_id,))]


def lead_of(case_id: str) -> str | None:
    r = state.one("SELECT officer FROM v5_members WHERE case_id = ? AND role = 'Lead IO'", (case_id,))
    return r["officer"] if r else None


def dataset_version(case_id: str) -> int:
    v = state.kv_get(f"dataset_version:{case_id}")
    if isinstance(v, int) and v >= 1:
        return v
    n = max(1, len(imported(case_id)))
    state.kv_set(f"dataset_version:{case_id}", n)
    return n


def bump_dataset_version(case_id: str) -> int:
    nxt = dataset_version(case_id) + 1
    state.kv_set(f"dataset_version:{case_id}", nxt)
    return nxt


# Uploads ----------------------------------------------------------------------------------------------------------

def start_upload(case_id: str, name: str, size: int, sha_client: str, by: str) -> dict[str, Any]:
    if size <= 0:
        raise ValueError("The file is empty.")
    if size > MAX_BYTES:
        raise ValueError(f"The file is larger than the limit of {MAX_BYTES / 1024**3:.0f} GB per file.")
    if not re.fullmatch(r"[0-9a-f]{64}|pending", sha_client):
        raise ValueError("The SHA-256 from the page is not valid.")
    old = state.one("SELECT * FROM v5_uploads WHERE case_id = ? AND name = ? AND size = ? AND sha_client = ? AND status = 'open'", (case_id, name, size, sha_client))
    if old:
        return {**old, "received": json.loads(old["received"]), "resumed": True}
    uid = "U" + secrets.token_hex(8)
    part = root(case_id) / "uploads" / f"{uid}.part"
    part.parent.mkdir(parents=True, exist_ok=True)
    with open(part, "wb") as f:
        f.truncate(size)
    state.execute("INSERT INTO v5_uploads (id, case_id, name, size, chunk, sha_client, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)",
                  (uid, case_id, name, size, CHUNK, sha_client, by, time.time()))
    audit(by, "evidence.upload.started", None, case=case_id, file=safe_name(name), size=size)
    return {"id": uid, "case_id": case_id, "name": name, "size": size, "chunk": CHUNK, "received": [], "status": "open", "resumed": False}


def upload(uid: str) -> dict[str, Any] | None:
    r = state.one("SELECT * FROM v5_uploads WHERE id = ?", (uid,))
    if r:
        r["received"] = json.loads(r["received"])
    return r


def put_chunk(uid: str, n: int, data: bytes) -> dict[str, Any]:
    import hashlib
    u = upload(uid)
    if not u or u["status"] != "open":
        raise KeyError("No open upload with this ID.")
    chunks = -(-u["size"] // u["chunk"])
    if not 0 <= n < chunks:
        raise ValueError("Chunk number out of range.")
    want = u["chunk"] if n < chunks - 1 else u["size"] - u["chunk"] * (chunks - 1)
    if len(data) != want:
        raise ValueError(f"Chunk {n} has {len(data)} bytes; {want} expected.")
    part = root(u["case_id"]) / "uploads" / f"{uid}.part"
    fd = os.open(part, os.O_WRONLY)
    try:
        os.pwrite(fd, data, n * u["chunk"])
    finally:
        os.close(fd)
    with _hash_lock:  # SHA-256 while streaming: chunks that arrive in order feed one running hash
        h = _hashers.get(uid)
        if h is None and n == 0:
            h = _hashers[uid] = [hashlib.sha256(), 0]
        if h is not None and h[1] == n:
            h[0].update(data)
            h[1] += 1
        received = sorted(set(u["received"]) | {n})
        state.execute("UPDATE v5_uploads SET received = ? WHERE id = ?", (json.dumps(received), uid))
    return {"received": len(received), "chunks": chunks}


def complete_upload(uid: str, by: str, sha_final: str | None = None, provenance: dict[str, Any] | None = None) -> dict[str, Any]:
    """sha_final: the page's SHA-256, computed chunk by chunk while it sent the file (when it started with "pending")."""
    u = upload(uid)
    if not u:
        raise KeyError("No upload with this ID.")
    if u["status"] == "done" and u["file_id"]:
        return file(u["file_id"]) or {}
    chunks = -(-u["size"] // u["chunk"])
    missing = sorted(set(range(chunks)) - set(u["received"]))
    if missing:
        raise ValueError(f"{len(missing)} parts have not arrived yet; the page sends them again.")
    part = root(u["case_id"]) / "uploads" / f"{uid}.part"
    with _hash_lock:
        h = _hashers.pop(uid, None)
    sha = h[0].hexdigest() if h is not None and h[1] == chunks else sha256_file(part)
    want = u["sha_client"] if u["sha_client"] != "pending" else (sha_final or "").lower() or None
    if want and sha != want:
        state.execute("UPDATE v5_uploads SET status = 'failed' WHERE id = ?", (uid,))
        part.unlink(missing_ok=True)
        raise ValueError("The file changed during transfer: the SHA-256 on the unit server differs from the page's. Please upload it again.")
    fid = new_file(u["case_id"], u["name"], part, sha, by, move=True, provenance=provenance)
    state.execute("UPDATE v5_uploads SET status = 'done', file_id = ? WHERE id = ?", (fid, uid))
    return file(fid) or {}


# Files ------------------------------------------------------------------------------------------------------------

def _next_id(case_id: str) -> str:
    n = state.one("SELECT count(*) AS n FROM v5_files WHERE case_id = ?", (case_id,))
    return f"{case_id}-F{(n['n'] if n else 0) + 1:03d}-{secrets.token_hex(2)}"


def provenance_of(p: dict[str, Any] | None) -> dict[str, str]:
    """Who sent the file (the operator or office, and its nodal officer), when it was received, how, and the request or
    reference number: free text, kept short, into the chain of custody with the SHA-256."""
    p = p or {}
    return {k: str(p.get(k) or "").strip()[:200] for k in ("sender", "nodal_officer", "received_on", "medium", "reference") if str(p.get(k) or "").strip()}


def new_file(case_id: str, name: str, src: Path, sha: str, by: str, move: bool = False, wait: bool = False, provenance: dict[str, Any] | None = None) -> str:
    """Keeps the original write-once, detects the layout, stores the first preview, then imports in the background.
    An Excel workbook is read through a CSV copy of its sheets (sheets.py); the workbook stays the original."""
    _migrate()
    dup = state.one("SELECT id, name FROM v5_files WHERE case_id = ? AND sha256 = ? AND status != 'duplicate'", (case_id, sha))
    fid = _next_id(case_id)
    orig = root(case_id) / "originals" / f"{fid}_{safe_name(name)}"
    orig.parent.mkdir(parents=True, exist_ok=True)
    (shutil.move if move else shutil.copyfile)(str(src), str(orig))
    os.chmod(orig, 0o444)
    now = time.time()
    state.execute("INSERT INTO v5_files (id, case_id, name, size, sha256, status, original, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'detecting', ?, ?, ?)",
                  (fid, case_id, name, orig.stat().st_size, sha, str(orig), by, now))
    prov = provenance_of(provenance)
    _set(fid, provenance=prov)
    audit(by, "evidence.uploaded", None, case=case_id, file=safe_name(name), file_id=fid, sha256=sha, size=orig.stat().st_size, provenance=prov)
    if dup:
        _set(fid, status="duplicate", reason=f"Same SHA-256 as {dup['name']}: not imported again.", finished_at=time.time())
        return fid
    saved = {r["key"]: json.loads(r["body"]) for r in state.query("SELECT key, body FROM v5_mappings")}
    read = orig
    try:
        from . import sheets
        if sheets.kind(orig):
            read = root(case_id) / "converted" / f"{fid}.csv"
            read.parent.mkdir(parents=True, exist_ok=True)
            info = sheets.to_csv(orig, read)
            _set(fid, source=str(read), meta={"workbook": info})
        d = detect.detect(read, name, saved)
    except Exception as e:  # noqa: BLE001
        _set(fid, status="failed", reason=f"The file could not be read: {type(e).__name__}.", finished_at=time.time())
        return fid
    lay = d.layout
    pv = engine.preview(read, d) if d.header else None
    _set(fid, header=d.header, header_line=d.header_line, meta={**d.meta, **({"workbook": info} if read != orig else {})}, preview=pv, candidates=d.candidates, kind=d.kind, request=d.request,
         operator=lay.operator if lay else None, layout=lay.code if lay else None, label=lay.label if lay else None, family=lay.family if lay else None)
    if lay is None:
        if not d.header:
            _set(fid, status="failed", reason="No header row was found in the first 64 KB: this does not look like an operator export.", finished_at=time.time())
        else:
            sample = [r["cells"] for r in (pv or {}).get("rows", [])]
            _set(fid, status="needs mapping", reason="The layout matches no saved operator format. Confirm the proposed column mapping.",
                 progress={"proposed": detect.propose(d.header, sample), "key": detect.header_key(d.header)})
        return fid
    _set(fid, status="queued", progress={"stage": "queued", "rows": 0})
    t = threading.Thread(target=_import, args=(fid, d, by), daemon=True, name=f"import-{fid}")
    t.start()
    if wait:
        t.join()
    return fid


def _import(fid: str, d: Detected, by: str) -> None:
    f = file(fid)
    if not f:
        return
    out = root(f["case_id"]) / "parquet" / fid
    with _parse_slots:
        _set(fid, status="reading", progress={"stage": "reading", "rows": 0})
        try:
            q = engine.run(Path(f.get("source") or f["original"]), d, fid, out, progress=lambda p: _set(fid, progress=p))
        except Exception as e:  # noqa: BLE001  shown to the officer, never a silent zero
            _set(fid, status="failed", reason=f"Recognised as {d.layout.operator if d.layout else 'unknown'}, but the import stopped: {type(e).__name__}: {str(e)[:160]}", finished_at=time.time())
            audit("Unit server", "evidence.import.failed", None, case=f["case_id"], file_id=fid)
            return
    _set(fid, status=q["status"], reason=q["reason"], quality=q, parquet=q["parquet"], finished_at=time.time(),
         progress={"stage": "done", "rows": q["rows"]})
    audit("Unit server", "evidence.imported" if q["status"] == "imported" else "evidence.import.failed", None, case=f["case_id"], file_id=fid, rows=q["rows"],
          layout=d.layout.code if d.layout else None, on_behalf=by)
    if q["status"] == "imported":
        bump_dataset_version(f["case_id"])
        add_subjects_from(fid)


def _set(fid: str, **kv: Any) -> None:
    if not kv:
        return
    cols = ", ".join(f"{k} = ?" for k in kv)
    vals = [json.dumps(v, default=str) if k in JSON_COLS else v for k, v in kv.items()]
    state.execute(f"UPDATE v5_files SET {cols} WHERE id = ?", (*vals, fid))


def file(fid: str) -> dict[str, Any] | None:
    _migrate()
    return _row(state.one("SELECT * FROM v5_files WHERE id = ?", (fid,)))


def files(case_id: str) -> list[dict[str, Any]]:
    _migrate()
    return [_row(r) for r in state.query("SELECT * FROM v5_files WHERE case_id = ? ORDER BY created_at", (case_id,))]  # type: ignore[misc]


def imported(case_id: str, ids: list[str] | None = None) -> list[dict[str, Any]]:
    out = [f for f in files(case_id) if f["status"] == "imported" and f["parquet"] and not f["excluded"]]
    return [f for f in out if f["id"] in ids] if ids else out


def save_mapping(fid: str, fields: dict[str, str | None], operator: str, family: str, date_order: str, by: str) -> dict[str, Any]:
    f = file(fid)
    if not f or f["status"] not in ("needs mapping", "failed"):
        raise ValueError("Only a file waiting for its mapping can be mapped.")
    header = f["header"] or []
    for v in fields.values():
        if v and v not in header:
            raise ValueError(f"Column {v} is not in the file's header.")
    if not fields.get("target") and not fields.get("public_ip"):
        raise ValueError("Map at least the target number (or, for internet records, the public IP).")
    if not fields.get("start") and not fields.get("date"):
        raise ValueError("Map the date (and time) column.")
    key = detect.header_key(header)
    body = {"key": key, "fields": {k: v for k, v in fields.items() if v}, "operator": operator, "family": family, "date_order": date_order,
            "label": f"{operator} {('internet sessions' if family == IPDR else 'call records')} (mapped by {by})"}
    state.execute("INSERT INTO v5_mappings (key, body, by, at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, by = excluded.by, at = excluded.at",
                  (key, json.dumps(body), by, time.time()))
    audit(by, "evidence.mapping.saved", None, case=f["case_id"], file_id=fid, key=key)
    d = detect.detect(Path(f.get("source") or f["original"]), f["name"], {key: body})
    if d.layout is None:
        raise ValueError("The mapping could not be applied.")
    _set(fid, status="queued", reason=None, operator=operator, layout=d.layout.code, label=d.layout.label, family=family, kind=d.kind, request=d.request)
    threading.Thread(target=_import, args=(fid, d, by), daemon=True).start()
    return {"key": key, "file_id": fid}


# Subjects ---------------------------------------------------------------------------------------------------------

def add_subjects_from(fid: str) -> None:
    """The target of a call-record or IPDR file by number becomes a case subject (source: file)."""
    import duckdb
    f = file(fid)
    if not f or not f["parquet"] or f["kind"] == "tower":
        return
    con = duckdb.connect()
    try:
        top = con.execute(f"SELECT target, count(*) n FROM '{f['parquet']}' WHERE target IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 1").fetchone()
        if f["request"] == "imei":
            im = con.execute(f"SELECT imei, count(*) FROM '{f['parquet']}' WHERE imei IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 1").fetchone()
            if im:
                state.execute("INSERT OR IGNORE INTO v5_subjects (case_id, value, kind, label, source, file_id) VALUES (?, ?, 'imei', ?, 'file', ?)",
                              (f["case_id"], im[0], f"Handset in {f['name']}", fid))
            return
    finally:
        con.close()
    if top and f["request"] in ("number", "ip"):
        if f["request"] == "ip":
            return  # an IPDR by public IP lists many subscribers; none of them is a subject by itself
        state.execute("INSERT OR IGNORE INTO v5_subjects (case_id, value, kind, label, source, file_id) VALUES (?, ?, 'number', ?, 'file', ?)",
                      (f["case_id"], top[0], f"{f['operator']} {'IPDR' if f['family'] == IPDR else 'CDR'} target", fid))


def subjects(case_id: str) -> list[dict[str, Any]]:
    return state.query("SELECT value, kind, label, source, file_id FROM v5_subjects WHERE case_id = ? ORDER BY rowid", (case_id,))


def add_subject(case_id: str, value: str, label: str, by: str) -> None:
    v = re.sub(r"[^0-9A-Za-z]", "", value)
    v = v[2:] if re.fullmatch(r"91[6-9]\d{9}", v) else v
    if not v:
        raise ValueError("Give a number or IMEI.")
    kind = "imei" if re.fullmatch(r"\d{14,16}", v) else "number"
    state.execute("INSERT OR REPLACE INTO v5_subjects (case_id, value, kind, label, source) VALUES (?, ?, ?, ?, 'officer')", (case_id, v, kind, label or f"Added by {by}"))
    audit(by, "subject.added", None, case=case_id, kind=kind)


def remove_subject(case_id: str, value: str, by: str) -> None:
    state.execute("DELETE FROM v5_subjects WHERE case_id = ? AND value = ?", (case_id, value))
    audit(by, "subject.removed", None, case=case_id)
