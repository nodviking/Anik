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
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import duckdb

from .detect import cells
from .layouts import CDR_FIELDS, IPDR, IPDR_FIELDS, Detected, Layout, norm

PART_BYTES = int(os.environ.get("ANIK_INGEST_PART_MB", "256")) * 1024 * 1024
MIN_COVERAGE = 0.95

SPLIT = """CASE WHEN contains(line, '"') THEN regexp_extract_all(',' || line, ',("(?:[^"]|"")*"|[^,]*)', 1) ELSE string_split(line, ',') END"""

SPLIT_QUOTED = """regexp_extract_all(',' || line, ',("(?:[^"]|"")*"|[^,]*)', 1)"""
SPLIT_PLAIN = """string_split(replace(line, '''', ''), ',')"""

MACROS = r"""
CREATE OR REPLACE MACRO unq(x) AS CASE WHEN x LIKE '"%"' AND length(x) >= 2 THEN replace(x[2:-2], '""', '"') ELSE x END;
CREATE OR REPLACE MACRO cl(x) AS nullif(trim(trim(trim(unq(CASE WHEN x LIKE '="%' THEN x[2:] ELSE x END)), '''')), '');
CREATE OR REPLACE MACRO cv_(x) AS CASE WHEN cl(x) IN ('-', '--', '---', 'NA', 'N/A', 'null', 'NULL', '404-70--') THEN NULL ELSE cl(x) END;
CREATE OR REPLACE MACRO cv(x) AS CASE WHEN x = '' THEN NULL
  WHEN x[1] NOT IN ('''', '=', '"', ' ') AND x[-1] NOT IN ('''', '"', ' ') THEN (CASE WHEN x IN ('-', '--', '---', 'NA', 'N/A', 'null', 'NULL', '404-70--') THEN NULL ELSE x END)
  ELSE cv_(x) END;
CREATE OR REPLACE MACRO cvf(x) AS CASE WHEN x IN ('', '-', '--', '---', 'NA', 'N/A', 'null', 'NULL', '404-70--') THEN NULL ELSE nullif(trim(x), '') END;
CREATE OR REPLACE MACRO nrm(d) AS CASE WHEN length(d) = 12 AND starts_with(d, '91') AND d[3] IN ('6', '7', '8', '9') THEN d[3:]
  WHEN length(d) = 11 AND starts_with(d, '0') AND d[2] IN ('6', '7', '8', '9') THEN d[2:] ELSE d END;
CREATE OR REPLACE MACRO num(c) AS CASE WHEN c IS NULL THEN NULL WHEN regexp_full_match(c, '[0-9]+') THEN nrm(c)
  WHEN regexp_full_match(c, '[0-9 +]+') THEN nrm(replace(replace(c, ' ', ''), '+', '')) ELSE c END;
CREATE OR REPLACE MACRO digits(c) AS CASE WHEN c IS NULL THEN NULL WHEN regexp_full_match(c, '[0-9]+') THEN c WHEN contains(upper(c), 'E+') THEN NULL
  ELSE nullif(regexp_replace(c, '[^0-9]', '', 'g'), '') END;
-- a 15 digit string whose last digit is the Luhn check digit of the first 14 (an IMEI)
CREATE OR REPLACE MACRO luhn15(s) AS length(s) = 15 AND list_sum(list_transform(range(1, 16), i -> CASE WHEN i % 2 = 0
  THEN (2 * ascii(s[i]) - 96) // 10 + (2 * ascii(s[i]) - 96) % 10 ELSE ascii(s[i]) - 48 END)) % 10 = 0;
CREATE OR REPLACE MACRO eplus(c) AS c IS NOT NULL AND regexp_full_match(trim(c), '[0-9]+([.][0-9]+)?[Ee][+][0-9]+');
CREATE OR REPLACE MACRO int_(c) AS coalesce(try_cast(c AS BIGINT), try_cast(try_cast(replace(c, ',', '') AS DOUBLE) AS BIGINT));
CREATE OR REPLACE MACRO dirx(c) AS CASE WHEN c IS NULL THEN NULL
  WHEN c IN ('IN', 'in', 'Incoming', 'INCOMING', 'SMT', 'a_in', 'MTC', 'MT', 'A2P_SMSIN', 'P2P_SMSIN', 'VDO-IN', 'IN-CC', 'v_in') THEN 'IN'
  WHEN c IN ('OUT', 'out', 'Outgoing', 'OUTGOING', 'SMO', 'a_out', 'MOC', 'MO', 'P2POUT', 'VDO-OUT', 'OUT-CC', 'v_out') THEN 'OUT'
  WHEN regexp_matches(lower(c), 'frw|fow|forward|^cf') THEN 'FWD'
  WHEN regexp_matches(lower(c), 'out|smo|^moc|^mo$') THEN 'OUT' ELSE 'IN' END;
CREATE OR REPLACE MACRO svcx(s, c) AS CASE
  WHEN s IN ('SMS', 'sms') THEN 'SMS'
  WHEN coalesce(s, '') IN ('Voice', 'VOICE', 'voice', '', 'a_in', 'a_out', 'a_frw', 'in', 'out', 'IN', 'OUT')
   AND coalesce(c, '') IN ('IN', 'OUT', 'in', 'out', 'Incoming', 'Outgoing', 'a_in', 'a_out', 'a_frw', 'frw', 'FOW', 'CALLFORWARD', 'Callforward', 'IN-CC', 'OUT-CC', '') THEN 'VOICE'
  WHEN regexp_matches(upper(coalesce(s, '') || ' ' || coalesce(c, '')), 'GPRS|DATA') THEN 'DATA'
  WHEN regexp_matches(upper(coalesce(s, '') || ' ' || coalesce(c, '')), 'SMS|A2P|P2P|P2A|SMT|SMO|DSM') THEN 'SMS'
  WHEN regexp_matches(upper(coalesce(s, '') || ' ' || coalesce(c, '')), 'VIDEO|VDO|^V_|\bV_') THEN 'VIDEO'
  ELSE 'VOICE' END;
"""


def _ts(lay: Layout, expr: str, formats: tuple[str, ...] | None = None) -> str:
    fmts = ", ".join("'" + f + "'" for f in (formats or lay.formats))
    t = f"coalesce(try_strptime({expr}, [{fmts}]), try_strptime(regexp_replace({expr}, '\\s+', ' ', 'g'), [{fmts}]))"
    return f"({t} + INTERVAL 330 MINUTE)" if lay.tz == "UTC" else t


def start_expr(lay: Layout, c: Callable[[str], str]) -> str:
    """The text the start time is read from (cleaned cells)."""
    if "start" in lay.fields:
        return c("start")
    return f"coalesce({c('date')}, '') || ' ' || coalesce({c('time')}, '')"


def select_sql(lay: Layout, header: list[str], formats: tuple[str, ...] | None = None) -> tuple[str, dict[str, int | None], list[int]]:
    """(SELECT list over the cleaned cells c<i>, column index per field, the cleaning SELECT that makes c<i> from f[]).
    Each referenced cell is cleaned once; the normalising expressions then work on clean text."""
    ix = {k: lay.col(header, k) for k in set(lay.fields) | {"target"}}
    used: set[int] = set()

    def c(k: str) -> str:
        alts = lay.cols(header, k)  # several columns can fill one field: the first that has a value wins, row by row
        if not alts:
            return "NULL::VARCHAR"
        used.update(alts)
        return f"c{alts[0]}" if len(alts) == 1 else "coalesce(" + ", ".join(f"c{i}" for i in alts) + ")"

    start = _ts(lay, start_expr(lay, c), formats)
    if "end" in lay.fields:
        end = _ts(lay, c("end"), formats)
    elif "end_date" in lay.fields:
        end = _ts(lay, f"coalesce({c('end_date')}, '') || ' ' || coalesce({c('end_time')}, '')", formats)
    else:
        end = f"({start} + to_seconds(coalesce(int_({c('duration')}), 0)))" if lay.family == IPDR else "NULL::TIMESTAMP"
    direction = f"dirx({c('direction')})"
    if lay.party_ab:
        target = f"CASE WHEN {direction} = 'OUT' THEN num({c('calling')}) ELSE num({c('called')}) END"
        other = f"CASE WHEN {direction} = 'OUT' THEN num({c('called')}) ELSE num({c('calling')}) END"
    else:
        target, other = f"num({c('target')})", f"num({c('other')})"
    if "latlon" in lay.fields:
        lat = f"try_cast(split_part({c('latlon')}, '/', 1) AS DOUBLE)"
        lon = f"try_cast(split_part({c('latlon')}, '/', 2) AS DOUBLE)"
    elif "lat" in lay.fields:
        lat, lon = f"try_cast({c('lat')} AS DOUBLE)", f"try_cast({c('lon')} AS DOUBLE)"
    elif "bts_first" in lay.fields:  # BSNL: "<site>_<city>_<code>;<lat>;<lon>"
        lat = f"try_cast(regexp_extract({c('bts_first')}, ';(-?[0-9]+\\.[0-9]+);(-?[0-9]+\\.[0-9]+)\\s*$', 1) AS DOUBLE)"
        lon = f"try_cast(regexp_extract({c('bts_first')}, ';(-?[0-9]+\\.[0-9]+);(-?[0-9]+\\.[0-9]+)\\s*$', 2) AS DOUBLE)"
    else:
        lat = lon = "NULL::DOUBLE"
    nat = c("nat_ip")
    pub_ip = f"coalesce({nat}, {c('public_ip')}, {c('src_ip')})"
    priv_ip = f"CASE WHEN {nat} IS NOT NULL THEN {c('src_ip')} ELSE {c('private_ip')} END"
    pub_port = f"coalesce(int_({c('nat_port')}), int_({c('public_port')}), CASE WHEN {nat} IS NULL THEN int_({c('src_port')}) END)"
    priv_port = f"CASE WHEN {nat} IS NOT NULL THEN int_({c('src_port')}) ELSE int_({c('private_port')}) END"
    service = "'DATA'" if lay.family == IPDR else f"svcx({c('service')}, {c('direction')})"
    cols = {
        "target": target, "other": other, "direction": "NULL::VARCHAR" if lay.family == IPDR else direction, "service": service,
        "start": start, "end": end, "duration": f"int_({c('duration')})",
        "cell_first": f"upper({c('cell_first')})", "cell_last": f"upper({c('cell_last')})", "bts_first": c("bts_first"),
        "lat": lat, "lon": lon, "imei": f"digits({c('imei')})", "imsi": f"digits({c('imsi')})", "lrn_operator": c("lrn_operator"),
        "roaming": c("roaming"), "public_ip": pub_ip, "public_port": pub_port, "private_ip": priv_ip, "private_port": priv_port,
        "dest_ip": c("dest_ip"), "dest_port": f"int_({c('dest_port')})", "bytes_up": f"int_({c('bytes_up')})", "bytes_down": f"int_({c('bytes_down')})",
        "apn": c("apn"), "rat": c("rat"), "connection": c("connection"), "protocol": c("protocol"),
    }
    if lay.family == IPDR:
        cols["other"], cols["lrn_operator"] = "NULL::VARCHAR", "NULL::VARCHAR"
    sel = ",\n  ".join(f"{v} AS \"{k}\"" for k, v in cols.items())
    return sel, ix, sorted(used)


def best_formats(con: duckdb.DuckDBPyConnection, lay: Layout, header: list[str], table: str) -> tuple[str, ...]:
    """The layout's formats, the one that reads most of a sample first (try_strptime stops at the first that fits)."""
    ix = {k: lay.col(header, k) for k in set(lay.fields)}
    expr = start_expr(lay, lambda k: f"c{ix[k]}" if ix.get(k) is not None else "NULL::VARCHAR")
    hits = []
    for f in lay.formats:
        n = con.execute(f"SELECT count(try_strptime({expr}, '{f}')) FROM (SELECT * FROM {table} LIMIT 500)").fetchone()[0]  # type: ignore[index]
        hits.append((n, f))
    best = max(hits)[1] if hits and max(hits)[0] else None
    return (best, *[f for f in lay.formats if f != best]) if best else lay.formats


def _parts(src: Path, work: Path) -> Iterator[Path]:
    """Line-aligned parts of at most PART_BYTES, each deleted once read: the extra disk is one part, not a copy of the
    file. Small files are read in place."""
    if src.stat().st_size <= PART_BYTES:
        yield src
        return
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
            del buf
            yield p
            p.unlink(missing_ok=True)
            k += 1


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
    """Normalises src into the folder out (one Parquet file per part). Returns the data-quality report, with
    "parquet" set to the glob of the parts. Bad rows raise nothing: they are counted with their reason."""
    lay = d.layout
    assert lay is not None
    t0 = time.time()
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    work = Path(tempfile.mkdtemp(prefix="anik-ingest-", dir=str(out.parent)))
    con = duckdb.connect()
    try:
        con.execute(f"SET temp_directory='{work}'")
        con.execute("SET preserve_insertion_order=true")
        con.execute(f"SET memory_limit='{os.environ.get('ANIK_INGEST_MEMORY', '4GB')}'")
        con.execute(MACROS)
        sel, ix, used = select_sql(lay, d.header)
        inner = ", ".join(f"f[{k + 1}] AS r{k}" for k in used) or "NULL AS r_none"
        outer = ", ".join(f"CLEAN(r{k}) AS c{k}" for k in used) or "NULL AS c_none"
        fmts: tuple[str, ...] | None = None
        timings: dict[str, float] = {}

        def x(label: str, sql: str) -> None:
            t = time.time()
            con.execute(sql)
            timings[label] = round(timings.get(label, 0.0) + time.time() - t, 2)
        width = len(d.header)
        hdr_norm = norm(",".join(d.header)).replace("'", "''")
        first_raw = next((h for h in d.header if h.strip()), "").replace("'", "''")[:30]
        # a plain line whose target and date cells are filled is data: the footer and padding checks are skipped for it
        key_cells: list[int] = [v for k in ("target", "calling", "nat_ip", "public_ip", "src_ip") if (v := ix.get(k)) is not None][:1] + [v for k in ("start", "date") if (v := ix.get(k)) is not None][:1]
        fast = (f"WHEN len(f) >= greatest(3, {width} * 0.5) AND " + " AND ".join(f"coalesce(f[{k + 1}], '') <> ''" for k in key_cells) + " THEN 'data'") if len(key_cells) == 2 else ""
        src_utf8 = src if d.encoding in ("utf-8", "utf-8-sig") else _utf8_copy(src, d.encoding, work)
        n_parts = max(1, -(-src_utf8.stat().st_size // PART_BYTES))
        offset = data_lines = unreadable = no_party = rows = 0
        skipped: dict[str, int] = {}
        damage: dict[str, int] = {}
        zero_lost: bool | None = None
        bad: str | None = None
        for i, p in enumerate(_parts(src_utf8, work)):
            raw = f"read_csv('{p}', columns={{'line': 'VARCHAR'}}, delim=e'\\x01', quote='', escape='', header=false, auto_detect=false)"
            x("read", f"CREATE OR REPLACE TEMP TABLE raw AS SELECT row_number() OVER () + {offset} AS line_no, line FROM {raw}")
            n_lines = con.execute("SELECT count(*) FROM raw").fetchone()[0]  # type: ignore[index]
            for quoted in (False, True):
                # Most lines have no double quote: apostrophes go from the whole line, cells split on commas and get a
                # cheap clean. Lines with double quotes take the full CSV unquoting, cell by cell.
                split = SPLIT_QUOTED if quoted else SPLIT_PLAIN
                cleaner = "cv_" if quoted else "cvf"
                stmt = f"""SELECT line_no, line, cls, {outer.replace('CLEAN', cleaner)} FROM (SELECT line_no, line, CASE
                    WHEN line IS NULL OR line = '' THEN 'blank line'
                    WHEN contains(line, '{first_raw}') AND trim(regexp_replace(lower(line), '[^a-z0-9]+', ' ', 'g')) = '{hdr_norm}' THEN 'repeated header'
                    {'' if quoted else fast}
                    WHEN trim(line) = '' THEN 'blank line'
                    WHEN regexp_full_match(trim(line), '[-=_*,. ]+') THEN 'separator line'
                    WHEN regexp_full_match(line, '[\\s",]*') THEN 'empty row'
                    WHEN len(f) < greatest(3, {width} * 0.5) OR len(f) - len(list_filter(f, x -> trim(x) IN ('', '""', '=""'))) < greatest(2, {width} * 0.25) THEN 'text line (banner or footer)'
                    ELSE 'data' END AS cls, {inner}
                    FROM (SELECT line_no, line, {split} AS f FROM raw WHERE line_no > {d.header_line} AND {'' if quoted else 'NOT '}contains(coalesce(line, ''), '"')))"""
                x("split+clean", f"CREATE OR REPLACE TEMP TABLE c1 AS {stmt}" if not quoted else f"INSERT INTO c1 {stmt}")
            con.execute("DROP TABLE raw")
            for k, c in con.execute("SELECT cls, count(*) FROM c1 WHERE cls != 'data' GROUP BY 1").fetchall():
                skipped[k] = skipped.get(k, 0) + int(c)
            if fmts is None:
                fmts = best_formats(con, lay, d.header, "(SELECT * FROM c1 WHERE cls = 'data')")
                sel, _, _ = select_sql(lay, d.header, fmts)
            x("normalise", f"CREATE OR REPLACE TEMP TABLE n AS SELECT '{file_id}' AS file_id, line_no, {sel}, line AS raw, contains(line, 'E+') AND regexp_matches(line, '[0-9]\\.[0-9]+E\\+[0-9]+') AS damaged FROM c1 WHERE cls = 'data' ORDER BY line_no")
            con.execute("DROP TABLE c1")
            zero_lost = _spreadsheet_damage(con, damage, zero_lost)
            dl, un, npy = con.execute("SELECT count(*), count(*) FILTER (WHERE start IS NULL), count(*) FILTER (WHERE start IS NOT NULL AND NOT damaged AND target IS NULL AND other IS NULL AND public_ip IS NULL) FROM n").fetchone()  # type: ignore[misc]
            data_lines, unreadable, no_party = data_lines + dl, unreadable + un, no_party + npy
            if un and bad is None:
                bad = con.execute("SELECT raw FROM n WHERE start IS NULL LIMIT 1").fetchone()[0]  # type: ignore[index]
            good = dl - un - npy
            if good:
                x("write", f"COPY (SELECT * FROM n WHERE start IS NOT NULL AND (damaged OR NOT (target IS NULL AND other IS NULL AND public_ip IS NULL))) TO '{out / f'part-{i:04d}.parquet'}' (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 262144)")
            rows += good
            con.execute("DROP TABLE n")
            offset += n_lines
            if progress:
                progress({"stage": "reading", "rows": rows, "part": i + 1, "parts": n_parts, "lines": offset})
        if unreadable:
            skipped["date or time not readable"] = unreadable
        if no_party:
            skipped["no number or IP in the row"] = no_party
        q = _finish(con, d, lay, ix, out, offset, t0, data_lines, rows, skipped, bad)
        q["timings"] = timings
        q["damage"] = damage
        return q
    finally:
        con.close()
        shutil.rmtree(work, ignore_errors=True)


def _spreadsheet_damage(con: duckdb.DuckDBPyConnection, damage: dict[str, int], zero_lost: bool | None) -> bool | None:
    """Damage from opening the file in a spreadsheet and saving it again. Such values are never used as identifiers:
    they are blanked in the normalised row, the row is kept and marked damaged, and the reason is counted.

    - Numbers shown in E+ form (7.0011E+09): the last digits are gone. Any such number in the row's numbers, IMEI,
      IMSI or cell IDs.
    - IMEIs that lost their leading zero: 14 digits where a zero in front gives a valid IMEI check digit. Decided once
      per file on the first part: at least 20 such values, 90 percent of all 14 digit IMEIs pass that test (a real
      14 digit IMEI passes it one time in ten) and no IMEI of the file starts with a zero (a spreadsheet drops them all).
    """
    e = con.execute("SELECT count(*) FROM n WHERE eplus(target) OR eplus(other) OR damaged AND (regexp_matches(raw, '(^|,)\\s*\"?[0-9]+[.][0-9]+[Ee][+][0-9]+'))").fetchone()[0]  # type: ignore[index]
    if e:
        con.execute("UPDATE n SET damaged = true, target = CASE WHEN eplus(target) THEN NULL ELSE target END, other = CASE WHEN eplus(other) THEN NULL ELSE other END, "
                    "cell_first = CASE WHEN eplus(cell_first) THEN NULL ELSE cell_first END, cell_last = CASE WHEN eplus(cell_last) THEN NULL ELSE cell_last END "
                    "WHERE eplus(target) OR eplus(other) OR damaged")
        damage["number in E+ form"] = damage.get("number in E+ form", 0) + int(e)
    if zero_lost is None:
        n14, ok14, z15 = con.execute("SELECT count(*) FILTER (WHERE length(imei) = 14), count(*) FILTER (WHERE length(imei) = 14 AND luhn15('0' || imei)), "
                                     "count(*) FILTER (WHERE length(imei) >= 15 AND starts_with(imei, '0')) FROM n").fetchone()  # type: ignore[misc]
        zero_lost = bool(ok14 >= 20 and ok14 >= 0.9 * n14 and z15 == 0)
    if zero_lost:
        z = con.execute("SELECT count(*) FROM n WHERE length(imei) = 14 AND luhn15('0' || imei)").fetchone()[0]  # type: ignore[index]
        if z:
            con.execute("UPDATE n SET damaged = true, imei = NULL WHERE length(imei) = 14 AND luhn15('0' || imei)")
            damage["IMEI lost its leading zero"] = damage.get("IMEI lost its leading zero", 0) + int(z)
    return zero_lost


def _finish(con: duckdb.DuckDBPyConnection, d: Detected, lay: Layout, ix: dict[str, int | None], folder: Path, lines: int, t0: float,
            data_lines: int, rows: int, skipped: dict[str, int], bad: str | None) -> dict[str, Any]:
    def q(sql: str) -> list[Any]:
        return con.execute(sql).fetchall()

    out = str(folder / "*.parquet")
    bad_date = [(bad,)] if bad else []
    src = {"start": ("start", "date"), "end": ("end", "end_date", "duration"), "public_ip": ("nat_ip", "public_ip", "src_ip"), "public_port": ("nat_port", "public_port", "src_port"),
           "private_ip": ("src_ip", "private_ip"), "private_port": ("src_port", "private_port"), "target": ("target", "calling"), "other": ("other", "called")}
    fields = [f for f in (CDR_FIELDS if lay.family != IPDR else IPDR_FIELDS) if any(ix.get(k) is not None for k in src.get(f, (f,)))]
    missing = {}
    if rows:
        # a duration is missing only on a call: an SMS has none
        # a port is needed only behind carrier NAT (IPv4); an IPv6 address names the subscriber by itself
        cnt = {f: ("count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO') AND duration IS NULL)" if f == "duration" and lay.family != IPDR
                   else "count(*) FILTER (WHERE public_port IS NULL AND contains(coalesce(public_ip, ''), '.'))" if f == "public_port"
                   else f"count(*) - count(\"{f}\")") for f in fields}
        agg = q("SELECT " + ", ".join(cnt.values()) + f" FROM '{out}'")[0]
        missing = {f: int(n) for f, n in zip(fields, agg, strict=True) if n}
    dup_key = "target, other, direction, start, duration, cell_first" if lay.family != IPDR else "target, public_ip, public_port, start, \"end\", dest_ip, dest_port, bytes_up, bytes_down"
    dups = q(f"SELECT count(*) - (SELECT count(*) FROM (SELECT DISTINCT {dup_key} FROM '{out}')) FROM '{out}'")[0][0] if rows else 0
    rng = q(f"SELECT min(start), max(start) FROM '{out}'")[0] if rows else (None, None)
    damaged = q(f"SELECT count(*) FROM '{out}' WHERE damaged")[0][0] if rows else 0
    outside = None
    if d.period and rows:
        from .layouts import DMY
        fmts = ", ".join("'" + f + "'" for f in (*DMY, "%d-%b-%Y", "%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d"))
        p = con.execute(f"SELECT try_strptime(?, [{fmts}]), try_strptime(?, [{fmts}])", [d.period[0], d.period[1]]).fetchall()[0]  # banner text is data: bound, not pasted
        if p[0] and p[1]:
            # a date alone covers its whole day; a time given to the minute (12:25:00) covers that whole minute
            hi = p[1].replace(second=59) if (p[1].hour or p[1].minute) and not p[1].second else p[1] if p[1].hour or p[1].minute or p[1].second else p[1].replace(hour=23, minute=59, second=59)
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
        "coverage": round(coverage, 4), "seconds": round(time.time() - t0, 2), "parquet": out if rows else None,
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
