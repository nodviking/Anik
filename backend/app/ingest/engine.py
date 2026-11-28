"""Import engine: one operator file to one Parquet file of normalised rows, each keeping its original line.

DuckDB reads the file as raw lines with their physical line numbers (in 256 MB line-aligned parts, so memory stays
bounded and progress is live), splits the CSV cells in SQL, and fills the normalised schema from the layout. The raw
line is kept next to every row, so the original view shows the operator's columns exactly as received.

Never a silent zero: a recognised file that gives no rows, or fewer than 95% of its data lines, is marked failed with
the reason (for example the first date that could not be read).
"""

from __future__ import annotations

import os
import shutil
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import duckdb

from .detect import cells
from .layouts import CDR_FIELDS, IPDR, IPDR_FIELDS, Detected, Layout, norm

PART_BYTES = int(os.environ.get("ANIK_INGEST_PART_MB", "256")) * 1024 * 1024
MIN_COVERAGE = 0.95

SPLIT = """CASE WHEN contains(line, '"') THEN regexp_extract_all(',' || line, ',("(?:[^"]|"")*"|[^,]*)', 1) ELSE string_split(line, ',') END"""

MACROS = r"""
CREATE OR REPLACE MACRO unq(x) AS CASE WHEN x LIKE '"%"' AND length(x) >= 2 THEN replace(x[2:-2], '""', '"') ELSE x END;
CREATE OR REPLACE MACRO cl(x) AS nullif(trim(trim(trim(unq(CASE WHEN x LIKE '="%' THEN x[2:] ELSE x END)), '''')), '');
CREATE OR REPLACE MACRO cv(x) AS CASE WHEN cl(x) IN ('-', '--', '---', 'NA', 'N/A', 'null', 'NULL', '404-70--') THEN NULL ELSE cl(x) END;
CREATE OR REPLACE MACRO nrm(d) AS CASE WHEN regexp_full_match(d, '91[6-9][0-9]{9}') THEN d[3:] WHEN regexp_full_match(d, '0[6-9][0-9]{9}') THEN d[2:] ELSE d END;
CREATE OR REPLACE MACRO num(x) AS CASE WHEN regexp_full_match(cv(x), '[0-9 +]+') THEN nrm(regexp_replace(cv(x), '[ +]', '', 'g')) ELSE cv(x) END;
CREATE OR REPLACE MACRO digits(x) AS CASE WHEN regexp_matches(coalesce(cv(x), ''), '[Ee]\+') THEN NULL ELSE nullif(regexp_replace(coalesce(cv(x), ''), '[^0-9]', '', 'g'), '') END;
CREATE OR REPLACE MACRO int_(x) AS try_cast(try_cast(replace(cv(x), ',', '') AS DOUBLE) AS BIGINT);
CREATE OR REPLACE MACRO dirx(x) AS CASE WHEN cv(x) IS NULL THEN NULL
  WHEN regexp_matches(lower(cv(x)), 'frw|fow|forward|^cf') THEN 'FWD'
  WHEN regexp_matches(lower(cv(x)), 'out|smo|^moc|^mo$') THEN 'OUT' ELSE 'IN' END;
CREATE OR REPLACE MACRO svcx(s, c) AS CASE
  WHEN regexp_matches(upper(coalesce(cv(s), '') || ' ' || coalesce(cv(c), '')), 'GPRS|DATA') THEN 'DATA'
  WHEN regexp_matches(upper(coalesce(cv(s), '') || ' ' || coalesce(cv(c), '')), 'SMS|A2P|P2P|P2A|SMT|SMO|DSM') THEN 'SMS'
  WHEN regexp_matches(upper(coalesce(cv(s), '') || ' ' || coalesce(cv(c), '')), 'VIDEO|VDO|^V_|\bV_') THEN 'VIDEO'
  ELSE 'VOICE' END;
CREATE OR REPLACE MACRO kindx(x) AS CASE WHEN x IS NULL THEN NULL WHEN regexp_full_match(x, '[6-9][0-9]{9}') THEN 'number'
  WHEN regexp_full_match(x, '[0-9]{3,6}') THEN 'short_code' WHEN regexp_full_match(x, '[A-Za-z]{2}-[A-Za-z0-9]+(-[A-Za-z])?') THEN 'sender_id' ELSE 'other' END;
"""


def _ts(lay: Layout, expr: str) -> str:
    fmts = ", ".join("'" + f + "'" for f in lay.formats)
    t = f"try_strptime(regexp_replace({expr}, '\\s+', ' ', 'g'), [{fmts}])"
    return f"({t} + INTERVAL 330 MINUTE)" if lay.tz == "UTC" else t


def select_sql(lay: Layout, header: list[str]) -> tuple[str, dict[str, int | None]]:
    """The SELECT that fills the normalised schema from the split cells f[]."""
    ix = {k: lay.col(header, k) for k in set(lay.fields) | {"target"}}

    def c(k: str) -> str:
        i = ix.get(k)
        return f"f[{i + 1}]" if i is not None else "NULL"

    if "start" in lay.fields:
        start = _ts(lay, f"cl({c('start')})")
    else:
        start = _ts(lay, f"coalesce(cl({c('date')}), '') || ' ' || coalesce(cl({c('time')}), '')")
    if "end" in lay.fields:
        end = _ts(lay, f"cl({c('end')})")
    elif "end_date" in lay.fields:
        end = _ts(lay, f"coalesce(cl({c('end_date')}), '') || ' ' || coalesce(cl({c('end_time')}), '')")
    else:
        end = f"({start} + to_seconds(coalesce(int_({c('duration')}), 0)))" if lay.family == IPDR else "NULL"
    direction = f"dirx({c('direction')})"
    if lay.party_ab:
        target = f"CASE WHEN {direction} = 'OUT' THEN num({c('calling')}) ELSE num({c('called')}) END"
        other = f"CASE WHEN {direction} = 'OUT' THEN num({c('called')}) ELSE num({c('calling')}) END"
    else:
        target, other = f"num({c('target')})", f"num({c('other')})"
    if "latlon" in lay.fields:
        lat = f"try_cast(split_part(cv({c('latlon')}), '/', 1) AS DOUBLE)"
        lon = f"try_cast(split_part(cv({c('latlon')}), '/', 2) AS DOUBLE)"
    elif "lat" in lay.fields:
        lat, lon = f"try_cast(cv({c('lat')}) AS DOUBLE)", f"try_cast(cv({c('lon')}) AS DOUBLE)"
    elif "bts_first" in lay.fields:  # BSNL: "<site>_<city>_<code>;<lat>;<lon>"
        lat = f"try_cast(regexp_extract(cv({c('bts_first')}), ';(-?[0-9]+\\.[0-9]+);(-?[0-9]+\\.[0-9]+)\\s*$', 1) AS DOUBLE)"
        lon = f"try_cast(regexp_extract(cv({c('bts_first')}), ';(-?[0-9]+\\.[0-9]+);(-?[0-9]+\\.[0-9]+)\\s*$', 2) AS DOUBLE)"
    else:
        lat = lon = "NULL"
    nat = f"cv({c('nat_ip')})"
    pub_ip = f"coalesce({nat}, cv({c('public_ip')}), cv({c('src_ip')}))"
    priv_ip = f"CASE WHEN {nat} IS NOT NULL THEN cv({c('src_ip')}) ELSE cv({c('private_ip')}) END"
    pub_port = f"coalesce(int_({c('nat_port')}), int_({c('public_port')}), CASE WHEN {nat} IS NULL THEN int_({c('src_port')}) END)"
    priv_port = f"CASE WHEN {nat} IS NOT NULL THEN int_({c('src_port')}) ELSE int_({c('private_port')}) END"
    service = "'DATA'" if lay.family == IPDR else f"svcx({c('service')}, {c('direction')})"
    cols = {
        "target": target, "other": other, "direction": "NULL" if lay.family == IPDR else direction, "service": service,
        "start": start, "end": end, "duration": f"int_({c('duration')})",
        "cell_first": f"upper(cv({c('cell_first')}))", "cell_last": f"upper(cv({c('cell_last')}))", "bts_first": f"cv({c('bts_first')})",
        "lat": lat, "lon": lon, "imei": f"digits({c('imei')})", "imsi": f"digits({c('imsi')})", "lrn_operator": f"cv({c('lrn_operator')})",
        "roaming": f"cv({c('roaming')})", "public_ip": pub_ip, "public_port": pub_port, "private_ip": priv_ip, "private_port": priv_port,
        "dest_ip": f"cv({c('dest_ip')})", "dest_port": f"int_({c('dest_port')})", "bytes_up": f"int_({c('bytes_up')})", "bytes_down": f"int_({c('bytes_down')})",
        "apn": f"cv({c('apn')})", "rat": f"cv({c('rat')})", "connection": f"cv({c('connection')})", "protocol": f"cv({c('protocol')})",
    }
    if lay.family == IPDR:
        for k in ("other", "lrn_operator"):
            cols[k] = "NULL"
    sel = ",\n  ".join(f"{v} AS \"{k}\"" for k, v in cols.items())
    return sel, ix


def _parts(src: Path, work: Path) -> list[tuple[Path, int]]:
    """Line-aligned parts of at most PART_BYTES. Small files are read in place."""
    size = src.stat().st_size
    if size <= PART_BYTES:
        return [(src, 0)]
    out: list[tuple[Path, int]] = []
    with open(src, "rb") as f:
        k = 0
        while True:
            buf = f.read(PART_BYTES)
            if not buf:
                break
            rest = f.readline()  # finish the current line
            p = work / f"part{k:04d}.csv"
            with open(p, "wb") as w:
                w.write(buf)
                w.write(rest)
            out.append((p, k))
            k += 1
    return out


def _utf8_copy(src: Path, enc: str, work: Path) -> Path:
    dst = work / "utf8.csv"
    with open(src, encoding=enc, errors="replace", newline="") as r, open(dst, "w", encoding="utf-8", newline="") as w:
        while True:
            s = r.read(16 * 1024 * 1024)
            if not s:
                break
            w.write(s.lstrip("﻿") if r.tell() <= 16 * 1024 * 1024 + 4 else s)
    return dst


def run(src: Path, d: Detected, file_id: str, out: Path, progress: Callable[[dict[str, Any]], None] | None = None) -> dict[str, Any]:
    """Normalises src into out (a Parquet file). Returns the data-quality report. Raises nothing for bad rows: they
    are counted with their reason."""
    lay = d.layout
    assert lay is not None
    t0 = time.time()
    out.parent.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="anik-ingest-", dir=str(out.parent)))
    con = duckdb.connect(str(work / "work.duckdb"))
    try:
        con.execute(f"SET temp_directory='{work}'")
        con.execute("SET preserve_insertion_order=true")
        con.execute(f"SET memory_limit='{os.environ.get('ANIK_INGEST_MEMORY', '4GB')}'")
        con.execute(MACROS)
        sel, ix = select_sql(lay, d.header)
        width = len(d.header)
        hdr_norm = norm(",".join(d.header))
        src_utf8 = src if d.encoding in ("utf-8", "utf-8-sig") else _utf8_copy(src, d.encoding, work)
        parts = _parts(src_utf8, work)
        offset = 0
        for i, (p, _k) in enumerate(parts):
            raw = f"read_csv('{p}', columns={{'line': 'VARCHAR'}}, delim=e'\\x01', quote='', escape='', header=false, auto_detect=false, ignore_errors=false)"
            con.execute(f"CREATE OR REPLACE TABLE raw AS SELECT row_number() OVER () + {offset} AS line_no, line FROM {raw}")
            n_lines = con.execute("SELECT count(*) FROM raw").fetchone()[0]  # type: ignore[index]
            con.execute(f"""CREATE OR REPLACE TABLE cls AS SELECT line_no, line, f, CASE
                WHEN line IS NULL OR trim(line) = '' THEN 'blank line'
                WHEN regexp_full_match(trim(line), '[-=_*,. ]+') THEN 'separator line'
                WHEN regexp_full_match(line, '[\\s",]*') THEN 'empty row'
                WHEN regexp_replace(lower(line), '[^a-z0-9]+', ' ', 'g') = ' ' || '{hdr_norm.replace("'", "''")}' || ' '
                  OR trim(regexp_replace(lower(line), '[^a-z0-9]+', ' ', 'g')) = '{hdr_norm.replace("'", "''")}' THEN 'repeated header'
                WHEN len(f) < greatest(3, {width} * 0.5) OR len(list_filter(f, x -> trim(x) NOT IN ('', '""', '=""'))) < greatest(2, {width} * 0.25) THEN 'text line (banner or footer)'
                ELSE 'data' END AS cls
                FROM (SELECT line_no, line, {SPLIT} AS f FROM raw WHERE line_no > {d.header_line})""")
            con.execute(f"CREATE {'OR REPLACE TABLE norm' if i == 0 else 'TABLE IF NOT EXISTS norm'} AS SELECT * FROM (SELECT '{file_id}' AS file_id, line_no, {sel}, line AS raw, regexp_matches(line, '[0-9]\\.[0-9]+E\\+[0-9]+') AS damaged FROM cls WHERE cls = 'data') LIMIT 0")
            con.execute(f"INSERT INTO norm SELECT '{file_id}' AS file_id, line_no, {sel}, line AS raw, regexp_matches(line, '[0-9]\\.[0-9]+E\\+[0-9]+') AS damaged FROM cls WHERE cls = 'data'")
            con.execute(f"CREATE {'OR REPLACE TABLE skipped' if i == 0 else 'TABLE IF NOT EXISTS skipped'} AS SELECT cls, count(*) n FROM cls WHERE cls != 'data' GROUP BY cls LIMIT 0")
            con.execute("INSERT INTO skipped SELECT cls, count(*) n FROM cls WHERE cls != 'data' GROUP BY cls")
            offset += n_lines
            if progress:
                rows = con.execute("SELECT count(*) FROM norm").fetchone()[0]  # type: ignore[index]
                progress({"stage": "reading", "rows": rows, "part": i + 1, "parts": len(parts), "lines": offset})
        return _finish(con, d, lay, ix, out, offset, t0)
    finally:
        con.close()
        shutil.rmtree(work, ignore_errors=True)


def _finish(con: duckdb.DuckDBPyConnection, d: Detected, lay: Layout, ix: dict[str, int | None], out: Path, lines: int, t0: float) -> dict[str, Any]:
    def q(sql: str) -> list[Any]:
        return con.execute(sql).fetchall()

    data_lines = q("SELECT count(*) FROM norm")[0][0]
    unreadable = q("SELECT count(*) FROM norm WHERE start IS NULL")[0][0]
    no_party = q("SELECT count(*) FROM norm WHERE start IS NOT NULL AND target IS NULL AND other IS NULL AND public_ip IS NULL")[0][0]
    bad_date = q("SELECT raw FROM norm WHERE start IS NULL LIMIT 1")
    con.execute(f"COPY (SELECT * FROM norm WHERE start IS NOT NULL AND NOT (target IS NULL AND other IS NULL AND public_ip IS NULL) ORDER BY line_no) TO '{out}' (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 262144)")
    rows = data_lines - unreadable - no_party
    skipped = {r[0]: int(r[1]) for r in q("SELECT cls, sum(n) FROM skipped GROUP BY cls")}
    if unreadable:
        skipped["date or time not readable"] = unreadable
    if no_party:
        skipped["no number or IP in the row"] = no_party
    src = {"start": ("start", "date"), "end": ("end", "end_date", "duration"), "public_ip": ("nat_ip", "public_ip", "src_ip"), "public_port": ("nat_port", "public_port", "src_port"),
           "private_ip": ("src_ip", "private_ip"), "private_port": ("src_port", "private_port"), "target": ("target", "calling"), "other": ("other", "called")}
    fields = [f for f in (CDR_FIELDS if lay.family != IPDR else IPDR_FIELDS) if any(ix.get(k) is not None for k in src.get(f, (f,)))]
    missing = {}
    if rows:
        agg = q("SELECT " + ", ".join(f"count(*) - count(\"{f}\")" for f in fields) + f" FROM '{out}'")[0]
        missing = {f: int(n) for f, n in zip(fields, agg, strict=True) if n}
    dup_key = "target, other, direction, start, duration, cell_first" if lay.family != IPDR else "target, public_ip, public_port, start, \"end\", dest_ip, dest_port, bytes_up, bytes_down"
    dups = q(f"SELECT count(*) - (SELECT count(*) FROM (SELECT DISTINCT {dup_key} FROM '{out}')) FROM '{out}'")[0][0] if rows else 0
    rng = q(f"SELECT min(start), max(start) FROM '{out}'")[0] if rows else (None, None)
    damaged = q(f"SELECT count(*) FROM '{out}' WHERE damaged")[0][0] if rows else 0
    outside = None
    if d.period and rows:
        from .layouts import DMY
        fmts = ", ".join("'" + f + "'" for f in (*DMY, "%d-%b-%Y", "%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d"))
        p = q(f"SELECT try_strptime('{d.period[0]}', [{fmts}]), try_strptime('{d.period[1]}', [{fmts}])")[0]
        if p[0] and p[1]:
            hi = p[1] if p[1].hour or p[1].minute or p[1].second else p[1].replace(hour=23, minute=59, second=59)
            first = "coalesce(\"end\", start)" if lay.family == IPDR else "start"  # a session may start before the window and run into it
            outside = q(f"SELECT count(*) FROM '{out}' WHERE {first} < TIMESTAMP '{p[0]}' OR start > TIMESTAMP '{hi}'")[0][0]
    coverage = rows / data_lines if data_lines else 0.0
    what = {"tower": "tower dump", "cdr": "call records", "ipdr": "internet sessions (IPDR)"}[d.kind]
    status, reason = "imported", None
    if data_lines == 0:
        status, reason = "failed", f"Recognised as {lay.operator} {what}, but the file has no data rows after the header."
    elif rows == 0 or coverage < MIN_COVERAGE:
        why = ""
        if bad_date:
            raw_cells = cells(bad_date[0][0])
            di = ix.get("start") if ix.get("start") is not None else ix.get("date")
            if di is not None and di < len(raw_cells):
                why = f": date format {raw_cells[di].strip()[:24]} not expected"
        status = "failed"
        reason = f"Recognised as {lay.operator} {what}, but {rows} of {data_lines} rows could be read{why}."
    return {
        "status": status, "reason": reason, "lines": lines, "data_lines": data_lines, "rows": rows, "skipped": skipped, "missing": missing,
        "duplicates": int(dups), "damaged": int(damaged), "outside_period": outside, "declared_total": d.declared_total,
        "period": list(d.period) if d.period else None, "first": rng[0].isoformat() if rng[0] else None, "last": rng[1].isoformat() if rng[1] else None,
        "coverage": round(coverage, 4), "seconds": round(time.time() - t0, 2),
    }


def preview(src: Path, d: Detected, n: int = 50) -> dict[str, Any]:
    """Header and first n data rows straight from the file head, before the full import (the first preview)."""
    from .detect import read_head
    head, _, _ = read_head(src)
    lines = head.replace("\r\n", "\n").split("\n")
    rows = []
    for i in range(d.header_line, len(lines) - 1):
        cs = cells(lines[i])
        if len([c for c in cs if c.strip()]) >= max(3, len(d.header) * 0.5) and norm(",".join(cs)) != norm(",".join(d.header)):
            rows.append({"line": i + 1, "cells": cs[: max(len(d.header), len(cs))]})
        if len(rows) >= n:
            break
    return {"header": d.header, "header_line": d.header_line, "rows": rows}
