"""The unit's cell tower list: a CSV or Excel file from the operators or the DoT, with a cell ID and a position for
each tower (and, when given, the azimuth and address). Columns are found by their names; when the cell ID or the
position cannot be found, the officer maps them by hand. The list is kept as one Parquet file in the unit's state
folder and joined to call records by the cell ID with punctuation and case removed (404-70-1402-21007 and
40470140221007 are the same tower). A tower that is in the records but not in the list has no position: the map
and the analyses say "position unknown" for it, never a guess.
"""

from __future__ import annotations

import csv
import json
import re
import secrets
import shutil
import time
from pathlib import Path
from typing import Any

import duckdb

from .. import state
from ..auditlog import audit
from . import sheets

FIELDS = ("cell", "lat", "lon", "azimuth", "address", "operator")
NEED = ("cell", "lat", "lon")
SYN: dict[str, tuple[str, ...]] = {
    "cell": ("cgi", "cell id", "cellid", "cell_id", "cell global identity", "cell global id", "ecgi", "cgi id", "cell"),
    "lat": ("latitude", "lat", "site latitude", "tower latitude", "lat dd"),
    "lon": ("longitude", "long", "lon", "lng", "site longitude", "tower longitude", "long dd"),
    "azimuth": ("azimuth", "azimuth degree", "azi", "bearing", "sector azimuth"),
    "address": ("address", "site address", "tower address", "location", "site name", "bts address", "area"),
    "operator": ("operator", "tsp", "service provider"),
}
MAX_BYTES = 200 * 1024 ** 2
KEY = "upper(regexp_replace(coalesce({c}, ''), '[^0-9A-Za-z]', '', 'g'))"


def folder() -> Path:
    d = state.state_dir() / "towers"
    d.mkdir(parents=True, exist_ok=True)
    return d


def parquet() -> Path:
    return folder() / "towers.parquet"


def meta() -> dict[str, Any]:
    m: dict[str, Any] = state.kv_get("tower_list") or {}
    return m


def _norm(h: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", h.lower()).strip()


def _read_rows(path: Path, limit: int | None = None) -> tuple[list[str], int, list[list[str]]]:
    """Header and rows of a CSV or Excel tower list. The header is the first row naming a cell ID column."""
    with open(path, encoding="utf-8-sig", errors="replace", newline="") as f:
        sample = f.read(65536)
    delim = max((",", ";", "\t", "|"), key=sample.count)
    with open(path, encoding="utf-8-sig", errors="replace", newline="") as f:
        rows = csv.reader(f, delimiter=delim)
        header: list[str] = []
        at = 0
        out: list[list[str]] = []
        for i, r in enumerate(rows, start=1):
            if not header:
                names = [_norm(x) for x in r]
                if any(n in SYN["cell"] for n in names) or sum(any(n in SYN[k] for n in names) for k in ("lat", "lon")) == 2:
                    header, at = [x.strip() for x in r], i
                elif i > 30:
                    break
                continue
            out.append(r)
            if limit and len(out) >= limit:
                break
    return header, at, out


def propose(header: list[str]) -> dict[str, str | None]:
    names = {_norm(h): h for h in header}
    return {k: next((names[s] for s in SYN[k] if s in names), None) for k in FIELDS}


def stage(src: Path, name: str, by: str) -> dict[str, Any]:
    """Keeps the uploaded list for the mapping step and imports it at once when every needed column is found."""
    token = secrets.token_hex(8)
    d = folder() / "staged"
    d.mkdir(exist_ok=True)
    csv_path = d / f"{token}.csv"
    k = sheets.kind(src)
    if k:
        book = d / f"{token}.{k}"  # the spreadsheet readers go by the file extension
        shutil.copyfile(src, book)
        try:
            sheets.to_csv(book, csv_path)
        finally:
            book.unlink(missing_ok=True)
    else:
        shutil.copyfile(src, csv_path)
    (d / f"{token}.json").write_text(json.dumps({"name": name, "by": by, "at": time.time()}))
    header, _, preview = _read_rows(csv_path, 5)
    if not header:
        raise ValueError("No header row with a cell ID column was found in the first 30 lines.")
    m = propose(header)
    if all(m[k] for k in NEED):
        return import_staged(token, m, by)
    return {"needs_mapping": True, "token": token, "name": name, "header": header, "proposed": m, "preview": preview}


def import_staged(token: str, mapping: dict[str, str | None], by: str) -> dict[str, Any]:
    if not re.fullmatch(r"[0-9a-f]{16}", token):
        raise KeyError("No such upload.")
    d = folder() / "staged"
    csv_path, info_path = d / f"{token}.csv", d / f"{token}.json"
    if not csv_path.is_file():
        raise KeyError("No such upload.")
    info = json.loads(info_path.read_text())
    header, at, _ = _read_rows(csv_path, 1)
    if any(not mapping.get(k) or mapping[k] not in header for k in NEED):
        raise ValueError("Choose the columns for the cell ID, the latitude and the longitude.")
    idx = {k: header.index(v) for k, v in mapping.items() if v and v in header}
    rows, skipped = [], {"no cell ID": 0, "position not readable": 0, "position outside India": 0}
    with open(csv_path, encoding="utf-8-sig", errors="replace", newline="") as f:
        sample = f.read(65536)
        f.seek(0)
        rd = csv.reader(f, delimiter=max((",", ";", "\t", "|"), key=sample.count))
        for i, r in enumerate(rd, start=1):
            if i <= at or not any(x.strip() for x in r):
                continue
            def g(k: str, r: list[str] = r) -> str:
                j = idx.get(k)
                return r[j].strip().strip("'\"") if j is not None and j < len(r) else ""
            cell = g("cell")
            if not cell:
                skipped["no cell ID"] += 1
                continue
            try:
                lat, lon = float(g("lat")), float(g("lon"))
            except ValueError:
                skipped["position not readable"] += 1
                continue
            if not (6 <= lat <= 38 and 68 <= lon <= 98):
                skipped["position outside India"] += 1
                continue
            try:
                az: float | None = float(g("azimuth")) if g("azimuth") else None
            except ValueError:
                az = None
            rows.append((cell, lat, lon, az, g("address")[:200] or None, g("operator")[:40] or None))
    if not rows:
        raise ValueError("No tower with a cell ID and a readable position was found.")
    con = duckdb.connect()
    try:
        con.execute("CREATE TABLE inc (cell VARCHAR, lat DOUBLE, lon DOUBLE, azimuth DOUBLE, address VARCHAR, operator VARCHAR)")
        con.executemany("INSERT INTO inc VALUES (?, ?, ?, ?, ?, ?)", rows)
        con.execute(f"CREATE TABLE new AS SELECT {KEY.format(c='cell')} AS cell_key, *, ? AS source FROM inc QUALIFY row_number() OVER (PARTITION BY cell_key ORDER BY cell) = 1", [info["name"]])
        before = 0
        if parquet().is_file():
            before = con.execute(f"SELECT count(*) FROM '{parquet()}'").fetchone()[0]  # type: ignore[index]
            con.execute(f"INSERT INTO new SELECT * FROM '{parquet()}' WHERE cell_key NOT IN (SELECT cell_key FROM new)")
        tmp = folder() / "towers.next.parquet"
        con.execute(f"COPY new TO '{tmp}' (FORMAT PARQUET)")
        total = con.execute("SELECT count(*) FROM new").fetchone()[0]  # type: ignore[index]
    finally:
        con.close()
    tmp.replace(parquet())
    csv_path.unlink(missing_ok=True)
    info_path.unlink(missing_ok=True)
    m = {"towers": int(total), "added": int(total) - int(before), "read": len(rows), "skipped": {k: v for k, v in skipped.items() if v},
         "source": info["name"], "at": time.time(), "by": by, "mapping": mapping}
    state.kv_set("tower_list", m)
    audit(by, "towers.imported", None, file=info["name"], towers=int(total), read=len(rows))
    return m


def search(q: str = "", limit: int = 100) -> dict[str, Any]:
    if not parquet().is_file():
        return {"meta": meta(), "rows": [], "total": 0}
    con = duckdb.connect()
    try:
        w, a = ("", []) if not q.strip() else (" WHERE cell_key LIKE ? OR lower(coalesce(address, '')) LIKE ?", [f"%{re.sub(r'[^0-9A-Za-z]', '', q).upper()}%", f"%{q.lower()}%"])
        total = con.execute(f"SELECT count(*) FROM '{parquet()}'{w}", a).fetchone()[0]  # type: ignore[index]
        rows = con.execute(f"SELECT cell, lat, lon, azimuth, address, operator FROM '{parquet()}'{w} ORDER BY cell LIMIT {int(limit)}", a).fetchall()
    finally:
        con.close()
    return {"meta": meta(), "total": int(total), "rows": [dict(zip(("cell", "lat", "lon", "azimuth", "address", "operator"), r, strict=True)) for r in rows]}


def join_sql(alias: str, cell_col: str) -> str:
    """LEFT JOIN clause adding the tower list as `alias` (columns lat, lon, azimuth, address), or nothing."""
    if not parquet().is_file():
        return f"LEFT JOIN (SELECT NULL::VARCHAR cell_key, NULL::DOUBLE lat, NULL::DOUBLE lon, NULL::DOUBLE azimuth, NULL::VARCHAR address WHERE false) {alias} ON false"
    return f"LEFT JOIN (SELECT cell_key, lat, lon, azimuth, address FROM '{parquet()}') {alias} ON {alias}.cell_key = {KEY.format(c=cell_col)}"
