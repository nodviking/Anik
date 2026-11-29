"""Queries over a case's Parquet files: records in the normalised and the original view, row detail, exports, and
the analyses. Every query names the files it used; every fact carries a citation (file, line).

Filters are pushed down to Parquet by DuckDB; the page receives aggregates and pages of rows, never the dataset.
Values are bound as parameters; only server-made file paths are written into the SQL.
"""

from __future__ import annotations

import csv
import io
import re
import tempfile
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

import duckdb

from . import store, towers
from .engine import MACROS, SPLIT
from .layouts import CDR_FIELDS, IPDR, IPDR_FIELDS

NIGHT = (22, 6)
_T = {"line_no": "BIGINT", "start": "TIMESTAMP", "end": "TIMESTAMP", "duration": "BIGINT", "lat": "DOUBLE", "lon": "DOUBLE", "public_port": "BIGINT", "private_port": "BIGINT",
      "dest_port": "BIGINT", "bytes_up": "BIGINT", "bytes_down": "BIGINT", "damaged": "BOOLEAN"}
EMPTY = [(c, _T.get(c, "VARCHAR")) for c in ("file_id", "line_no", "target", "other", "direction", "service", "start", "end", "duration", "cell_first", "cell_last", "bts_first", "lat", "lon",
                                              "imei", "imsi", "lrn_operator", "roaming", "public_ip", "public_port", "private_ip", "private_port", "dest_ip", "dest_port", "bytes_up",
                                              "bytes_down", "apn", "rat", "connection", "protocol", "raw", "damaged")]
OPERATORS = ("Airtel", "Jio", "Vodafone Idea", "BSNL")


@dataclass
class Scope:
    case_id: str
    files: list[str] | None = None  # file IDs; None = all imported files
    operator: str | None = None
    kind: str | None = None  # cdr, tower, ipdr
    layout: str | None = None
    date_from: str | None = None
    date_to: str | None = None
    night: bool = False
    day: bool = False
    night_start: int = NIGHT[0]
    night_end: int = NIGHT[1]
    direction: str | None = None
    service: str | None = None
    types: str | None = None
    alpha: bool = False
    has_imei: bool = False
    subject: str | None = None
    number: str | None = None
    tower: str | None = None
    imei: str | None = None
    text: str | None = None
    picked: list[dict[str, Any]] = field(default_factory=list)

    @classmethod
    def of(cls, case_id: str, p: dict[str, Any]) -> Scope:
        files = p.get("files")
        if isinstance(files, str):
            files = [x for x in files.split(",") if x and x != "all"] or None
        s = cls(case_id, files or None)
        for k in ("operator", "kind", "layout", "direction", "service", "types", "subject", "number", "tower", "imei", "text"):
            v = p.get(k)
            if v not in (None, "", "all"):
                setattr(s, k, str(v).strip())
        s.date_from, s.date_to = p.get("from") or None, p.get("to") or None
        tod = str(p.get("tod") or "").lower()
        s.night = tod == "night" or str(p.get("night", "")).lower() in ("1", "true", "yes")
        s.day = tod == "day" or str(p.get("day", "")).lower() in ("1", "true", "yes")
        s.alpha = str(p.get("alpha", "")).lower() in ("1", "true", "yes")
        s.has_imei = str(p.get("has_imei", "")).lower() in ("1", "true", "yes")
        s.night_start, s.night_end = int(p.get("night_start") or NIGHT[0]), int(p.get("night_end") or NIGHT[1])
        return s

    def chosen(self) -> list[dict[str, Any]]:
        if not self.picked:
            fs = store.imported(self.case_id, self.files)
            if self.operator:
                fs = [f for f in fs if f["operator"] == self.operator]
            if self.kind:
                fs = [f for f in fs if (f["kind"] == self.kind) or (self.kind == "cdr" and f["family"] == "cdr" and f["kind"] != "tower" and self.kind != "tower")]
            if self.layout:
                fs = [f for f in fs if f"{f['operator']}|{f['layout']}" == self.layout or f["layout"] == self.layout]
            self.picked = fs
        return self.picked

    def used(self) -> list[dict[str, str]]:
        return [{"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"]} for f in self.chosen()]

    def where(self, alias: str = "") -> tuple[str, list[Any]]:
        a = alias + "." if alias else ""
        w: list[str] = ["TRUE"]
        args: list[Any] = []
        if self.date_from:
            w.append(f"{a}start >= ?::TIMESTAMP")
            args.append(_ts(self.date_from, False))
        if self.date_to:
            w.append(f"{a}start <= ?::TIMESTAMP")
            args.append(_ts(self.date_to, True))
        if self.night:
            w.append(f"(hour({a}start) >= ? OR hour({a}start) < ?)")
            args += [self.night_start, self.night_end]
        elif self.day:
            w.append(f"(hour({a}start) >= ? AND hour({a}start) < ?)")
            args += [self.night_end, self.night_start]
        if self.direction:
            w.append(f"{a}direction = ?")
            args.append(self.direction.upper())
        if self.service:
            w.append(f"{a}service = ?")
            args.append(self.service.upper())
        if self.types:
            parts = [t.strip().upper() for t in self.types.split(",") if t.strip()]
            tc: list[str] = []
            for pt in parts:
                if pt == "MO":
                    tc.append(f"({a}service = 'VOICE' AND {a}direction = 'OUT')")
                elif pt == "MT":
                    tc.append(f"({a}service = 'VOICE' AND {a}direction = 'IN')")
                elif pt == "SMS-O":
                    tc.append(f"({a}service = 'SMS' AND {a}direction = 'OUT')")
                elif pt == "SMS-T":
                    tc.append(f"({a}service = 'SMS' AND {a}direction = 'IN')")
                elif pt in ("VOICE", "SMS", "DATA", "VIDEO"):
                    tc.append(f"({a}service = '{pt}')")
            if tc:
                w.append("(" + " OR ".join(tc) + ")")
        for v, cols in ((self.subject, ("target", "other", "imei")), (self.number, ("target", "other"))):
            if v:
                n = norm_number(v)
                has_ipdr = any(f.get("family") == IPDR for f in self.chosen())
                if has_ipdr and (re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", n) or (":" in n and re.fullmatch(r"[0-9a-fA-F:]+", n))):
                    w.append("(" + " OR ".join(f"{a}{c} = ?" for c in cols) + f" OR cast({a}dest_ip as varchar) = ? OR cast({a}public_ip as varchar) = ?)")
                    args += [n] * (len(cols) + 2)
                else:
                    w.append("(" + " OR ".join(f"{a}{c} = ?" for c in cols) + ")")
                    args += [n] * len(cols)
        if self.tower:
            tu = self.tower.upper()
            w.append(f"(contains(upper(coalesce({a}cell_first, '')), ?) OR contains(upper(coalesce({a}cell_last, '')), ?))")
            args += [tu, tu]
        if self.alpha:
            w.append(f"({a}other IS NOT NULL AND length(trim({a}other)) > 0 AND NOT regexp_matches({a}other, '^[6-9]\\d{{9}}$'))")
        if self.has_imei:
            w.append(f"({a}imei IS NOT NULL AND length(trim({a}imei)) >= 14)")
        if self.imei:
            w.append(f"left({a}imei, 14) = ?")
            args.append(re.sub(r"\D", "", self.imei)[:14])
        if self.text:
            w.append(f"contains(lower({a}raw), ?)")
            args.append(self.text.lower())
        return " AND ".join(w), args


def norm_number(v: str) -> str:
    s = re.sub(r"[\s+-]", "", v.strip())
    if re.fullmatch(r"91[6-9]\d{9}", s):
        return s[2:]
    if re.fullmatch(r"0[6-9]\d{9}", s):
        return s[1:]
    return s


def _ts(v: str, end: bool) -> str:
    v = v.strip().replace("T", " ")
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{4})(.*)", v)  # DD-MM-YYYY from the page
    if m:
        v = f"{m[3]}-{m[2]}-{m[1]}{m[4]}"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        v += " 23:59:59" if end else " 00:00:00"
    datetime.fromisoformat(v)  # raises on a bad date
    return v


def connect() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute(MACROS)
    return con


def src(files: list[dict[str, Any]]) -> str:
    if not files:
        return "(SELECT * FROM (SELECT " + ", ".join(f"NULL::{t} \"{c}\"" for c, t in EMPTY) + ") WHERE FALSE)"
    paths = ", ".join("'" + f["parquet"].replace("'", "''") + "'" for f in files)
    return f"read_parquet([{paths}], union_by_name=true)"


def _names(files: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {f["id"]: f for f in files}


# Records ----------------------------------------------------------------------------------------------------------

def layouts_in(case_id: str, files: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    fs = files if files is not None else store.imported(case_id)
    out: dict[str, dict[str, Any]] = {}
    for f in fs:
        k = f"{f['operator']}|{f['layout']}"
        o = out.setdefault(k, {"key": k, "operator": f["operator"], "layout": f["layout"], "label": f["label"], "columns": len(f["header"] or []), "files": 0})
        o["files"] += 1
    return list(out.values())


def _pick_subjects(targets: list[str] | None, known_set: set[str]) -> tuple[list[str], int]:
    """Return case subjects present in `targets` first, falling back to up to 6 targets, plus total distinct targets."""
    vals = [x for x in (targets or []) if x]
    known = [x for x in vals if x in known_set]
    if known:
        return known[:8], len(vals)
    return vals[:6], len(vals)


def records(s: Scope, view: str = "normalised", offset: int = 0, limit: int = 100, sort: str = "file") -> dict[str, Any]:
    fs = s.chosen()
    limit = max(1, min(int(limit), 500))
    offset = max(0, int(offset))
    lays = layouts_in(s.case_id, fs)
    names = _names(fs)
    known_set = {x["value"] for x in store.subjects(s.case_id) if x["kind"] == "number"}
    con = connect()
    try:
        w, args = s.where()
        total = con.execute(f"SELECT count(*) FROM {src(fs)} WHERE {w}", args).fetchone()[0]  # type: ignore[index]
        if view == "contacts":
            has_ipdr = any(f.get("family") == IPDR for f in fs)
            ipdr_only = has_ipdr and (s.kind == IPDR or (s.service or "").upper() == "DATA" or (bool(fs) and all(f.get("family") == IPDR for f in fs)))

            def _run_contacts(party_expr: str, extra_cond: str) -> tuple[list[Any], int, int]:
                cq = f"""SELECT target, {party_expr} AS party,
                      count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')) AS c_cnt,
                      count(*) FILTER (WHERE service = 'SMS') AS s_cnt,
                      coalesce(sum(duration), 0) AS secs,
                      count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) AS n_cnt,
                      count(DISTINCT start::DATE) AS d_cnt,
                      min(start), max(start), arg_min(file_id, start), arg_min(line_no, start), count(*) AS tot_cnt
                      FROM {src(fs)} WHERE {w} AND {extra_cond}
                      GROUP BY 1, 2 ORDER BY tot_cnt DESC, secs DESC LIMIT {limit} OFFSET {offset}"""
                crows = con.execute(cq, args).fetchall()
                cagg = con.execute(
                    f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {src(fs)} WHERE {w} AND {extra_cond} GROUP BY target, {party_expr})",
                    args,
                ).fetchone()
                return crows, *( (int(cagg[0]), int(cagg[1])) if cagg else (0, 0) )

            ipdr_expr = "coalesce(nullif(trim(other), ''), nullif(trim(cast(dest_ip as varchar)), ''), nullif(trim(cast(public_ip as varchar)), ''))"
            if ipdr_only:
                rows, gtot, max_ev = _run_contacts(ipdr_expr, f"{ipdr_expr} IS NOT NULL")
            else:
                rows, gtot, max_ev = _run_contacts("other", "other IS NOT NULL AND length(trim(other)) > 0 AND service != 'DATA'")
                if gtot == 0 and total > 0 and has_ipdr:
                    rows, gtot, max_ev = _run_contacts(ipdr_expr, f"{ipdr_expr} IS NOT NULL")
            shared_nums: set[str] = set()
            if rows and len(known_set) >= 2 and not ipdr_only:
                nums = list({r[1] for r in rows})
                n_marks = ", ".join("?" for _ in nums)
                k_marks = ", ".join("?" for _ in known_set)
                shared_rows = con.execute(
                    f"SELECT other FROM {src(fs)} WHERE target IN ({k_marks}) AND other IN ({n_marks}) GROUP BY 1 HAVING count(DISTINCT target) >= 2",
                    [*known_set, *nums],
                ).fetchall()
                shared_nums = {sr[0] for sr in shared_rows}
            elif rows and not ipdr_only:
                nums = list({r[1] for r in rows})
                n_marks = ", ".join("?" for _ in nums)
                shared_rows = con.execute(
                    f"SELECT other FROM {src(fs)} WHERE {w} AND other IN ({n_marks}) GROUP BY 1 HAVING count(DISTINCT target) >= 2",
                    [*args, *nums],
                ).fetchall()
                shared_nums = {sr[0] for sr in shared_rows}
            return {"view": "contacts", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays,
                    "groups": [{"subject": r[0] or "", "number": r[1], "calls": int(r[2]), "sms": int(r[3]), "seconds": int(r[4]),
                                "night": int(r[5]), "days": int(r[6]), "first": _j(r[7]), "last": _j(r[8]),
                                "file_id": r[9], "file": names[r[9]]["name"] if r[9] in names else r[9], "line": r[10], "events": int(r[11]),
                                "shared": r[1] in shared_nums} for r in rows]}
        if view == "towers":
            wr, rargs = s.where("r")
            q = f"""SELECT r.cell_first,
                  any_value(coalesce(nullif(nullif(trim(r.bts_first), ''), trim(r.cell_first)), t.address, nullif(trim(r.bts_first), ''), '')),
                  coalesce(any_value(r.lat), any_value(t.lat)),
                  coalesce(any_value(r.lon), any_value(t.lon)),
                  list(DISTINCT r.target) FILTER (WHERE r.target IS NOT NULL),
                  min(r.start), max(r.start), count(*) n
                  FROM {src(fs)} r {towers.join_sql('t', 'r.cell_first')}
                  WHERE {wr} AND r.cell_first IS NOT NULL AND length(trim(r.cell_first)) > 0
                  GROUP BY 1 ORDER BY n DESC LIMIT {limit} OFFSET {offset}"""
            rows = con.execute(q, rargs).fetchall()
            agg = con.execute(f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {src(fs)} WHERE {w} AND cell_first IS NOT NULL AND length(trim(cell_first)) > 0 GROUP BY cell_first)", args).fetchone()
            gtot, max_ev = (int(agg[0]), int(agg[1])) if agg else (0, 0)
            groups = []
            for r in rows:
                subs, uniq = _pick_subjects(r[4], known_set)
                groups.append({"cell": r[0], "area": r[1] or "", "lat": r[2], "lon": r[3], "subjects": subs, "unique_numbers": uniq,
                               "first": _j(r[5]), "last": _j(r[6]), "events": int(r[7])})
            return {"view": "towers", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays, "groups": groups}
        if view == "days":
            q = f"""SELECT start::DATE d, count(*) n,
                  count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')) c_cnt,
                  count(*) FILTER (WHERE service = 'SMS') s_cnt,
                  count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) n_cnt,
                  list(DISTINCT target) FILTER (WHERE target IS NOT NULL)
                  FROM {src(fs)} WHERE {w} AND start IS NOT NULL GROUP BY 1 ORDER BY d DESC LIMIT {limit} OFFSET {offset}"""
            rows = con.execute(q, args).fetchall()
            agg = con.execute(f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {src(fs)} WHERE {w} AND start IS NOT NULL GROUP BY start::DATE)", args).fetchone()
            gtot, max_ev = (int(agg[0]), int(agg[1])) if agg else (0, 0)
            groups = []
            for r in rows:
                subs, uniq = _pick_subjects(r[5], known_set)
                groups.append({"day": str(r[0]), "events": int(r[1]), "calls": int(r[2]), "sms": int(r[3]), "night": int(r[4]), "subjects": subs, "unique_numbers": uniq})
            return {"view": "days", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays, "groups": groups}
        order = {"file": "file_id, line_no", "start": "start, file_id, line_no", "-start": "start DESC, file_id, line_no"}.get(sort, "file_id, line_no")
        if view == "original":
            if len(lays) != 1:
                return {"view": "original", "needs_layout": True, "layouts": lays, "total": total, "rows": [], "columns": [], "files_used": s.used()}
            header = fs[0]["header"] or []
            rows = con.execute(f"SELECT file_id, line_no, list_transform({SPLIT}, x -> unq(x)) cells FROM (SELECT file_id, line_no, raw AS line FROM {src(fs)} WHERE {w} ORDER BY {order} LIMIT {limit} OFFSET {offset})", args).fetchall()
            return {"view": "original", "layout": lays[0], "columns": header, "total": total, "offset": offset, "files_used": s.used(),
                    "rows": [{"file_id": r[0], "file": names[r[0]]["name"], "line": r[1], "cells": list(r[2])[: max(len(header), len(r[2]))]} for r in rows]}
        fams = {f["family"] for f in fs}
        cols = list(CDR_FIELDS if fams <= {"cdr"} else IPDR_FIELDS if fams == {IPDR} else (*CDR_FIELDS, *[c for c in IPDR_FIELDS if c not in CDR_FIELDS]))
        q = f"SELECT file_id, line_no, {', '.join(_q(c) for c in cols)}, damaged FROM {src(fs)} WHERE {w} ORDER BY {order} LIMIT {limit} OFFSET {offset}"
        rows = con.execute(q, args).fetchall()
        return {"view": "normalised", "columns": cols, "total": total, "offset": offset, "layouts": lays, "files_used": s.used(),
                "rows": [{"file_id": r[0], "file": names[r[0]]["name"], "line": r[1], "values": dict(zip(cols, [_j(v) for v in r[2:-1]], strict=True)), "damaged": bool(r[-1])} for r in rows]}
    finally:
        con.close()


def _q(c: str) -> str:
    return f'"{c}"'


def _j(v: Any) -> Any:
    return v.isoformat(sep=" ") if isinstance(v, datetime) else v


def row(case_id: str, file_id: str, line: int) -> dict[str, Any]:
    f = store.file(file_id)
    if not f or f["case_id"] != case_id or not f["parquet"]:
        raise KeyError("No such file in this case.")
    con = connect()
    try:
        cur = con.execute(f"SELECT *, list_transform({SPLIT}, x -> unq(x)) cells FROM (SELECT *, raw AS line FROM '{f['parquet']}' WHERE line_no = ?)", [int(line)])
        r = cur.fetchone()
        if not r:
            raise KeyError("No such row.")
        names = [d[0] for d in (cur.description or [])]
        d = dict(zip(names, r, strict=True))
    finally:
        con.close()
    header = f["header"] or []
    cells = list(d.pop("cells"))
    raw = d.pop("raw")
    d.pop("line", None)
    original = [{"column": header[i] if i < len(header) else f"(column {i + 1})", "value": v} for i, v in enumerate(cells)]
    return {"file": {"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"], "label": f["label"]}, "line": int(line),
            "original": original, "normalised": {k: _j(v) for k, v in d.items() if k not in ("file_id", "line_no")}, "raw": raw}


def export(s: Scope, view: str, fmt: str, sort: str = "file") -> tuple[Path, str]:
    """The rows as shown (same view, same columns, same filters) to a CSV or Excel file. Excel stops at its sheet limit."""
    fs = s.chosen()
    w, args = s.where()
    con = connect()
    tmp = Path(tempfile.mkdtemp(prefix="anik-export-"))
    names = {f["id"]: f["name"] for f in fs}
    order = {"start": "start", "-start": "start DESC"}.get(sort, "file_id, line_no")
    try:
        con.execute("CREATE TEMP TABLE fn (id VARCHAR, name VARCHAR)")
        con.executemany("INSERT INTO fn VALUES (?, ?)", list(names.items()))
        if view == "original":
            lays = layouts_in(s.case_id, fs)
            if len(lays) != 1:
                raise ValueError("Choose one layout for the original view.")
            header = fs[0]["header"] or []
            sel = ", ".join(f"cells[{i + 1}] AS \"{h.replace(chr(34), '')}\"" for i, h in enumerate(header))
            q = f"SELECT fn.name AS \"File\", line_no AS \"Line\", {sel} FROM (SELECT file_id, line_no, start, list_transform({SPLIT}, x -> unq(x)) cells FROM (SELECT file_id, line_no, start, raw AS line FROM {src(fs)} WHERE {w})) r JOIN fn ON fn.id = r.file_id ORDER BY {order}"
        else:
            fams = {f["family"] for f in fs}
            cols = list(CDR_FIELDS if fams <= {"cdr"} else IPDR_FIELDS if fams == {IPDR} else (*CDR_FIELDS, *[c for c in IPDR_FIELDS if c not in CDR_FIELDS]))
            q = f"SELECT fn.name AS \"File\", line_no AS \"Line\", {', '.join(_q(c) for c in cols)} FROM {src(fs)} r JOIN fn ON fn.id = r.file_id WHERE {s.where('r')[0]} ORDER BY {order}"
        if fmt == "csv":
            out = tmp / "records.csv"
            con.execute(f"COPY ({q}) TO '{out}' (HEADER, DELIMITER ',')", args)
            return out, "text/csv"
        from openpyxl import Workbook
        out = tmp / "records.xlsx"
        wb = Workbook(write_only=True)
        ws = wb.create_sheet("Records")
        cur = con.execute(q, args)
        ws.append([d[0] for d in (cur.description or [])])
        n = 0
        while True:
            batch = cur.fetchmany(10000)
            if not batch:
                break
            for r in batch:
                ws.append([_j(v) for v in r])
                n += 1
                if n >= 1_048_570:
                    break
            if n >= 1_048_570:
                break
        wb.save(out)
        return out, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    finally:
        con.close()


def csv_cells(line: str) -> list[str]:
    return next(csv.reader(io.StringIO(line)))


def search(case_ids: list[str], text: str) -> dict[str, Any]:
    """One search across the cases the officer may read: a phone number however written, an IMEI, an IP address or a
    cell ID, found in every imported file; anything else is matched to case numbers, titles and FIR numbers. Each hit
    gives the count, the first and last record and the first row as a citation."""
    q = text.strip()
    digits = re.sub(r"[\s+-]", "", q)
    kind, value, cond = "text", q, ""
    if re.fullmatch(r"\d{3}-\d{2,3}-[0-9A-Fa-f]+-[0-9A-Fa-f]+", q):  # a CGI with dashes: 404-70-1402-21007
        kind, value, cond = "cell", q.upper(), "upper(cell_first) = ? OR upper(cell_last) = ? OR upper(cell_first) = ?"
    elif re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", q) or (":" in q and re.fullmatch(r"[0-9a-fA-F:]+", q)):
        kind, value, cond = "ip", q.lower(), "lower(public_ip) = ? OR lower(private_ip) = ? OR lower(dest_ip) = ?"
    elif re.fullmatch(r"\d{14,16}", digits):
        kind, value, cond = "imei", digits[:14], "left(imei, 14) = ? OR left(imei, 14) = ? OR left(imei, 14) = ?"
    elif re.fullmatch(r"(91|0)?[6-9]\d{9}", digits):
        kind, value, cond = "number", norm_number(digits), "target = ? OR other = ? OR target = ?"
    elif re.fullmatch(r"[0-9A-Fa-f-]{10,24}", q) and any(c in q for c in "-ABCDEFabcdef") and not q.upper().startswith("CR-"):
        kind, value, cond = "cell", q.upper(), "upper(cell_first) = ? OR upper(cell_last) = ? OR upper(cell_first) = ?"
    hits: list[dict[str, Any]] = []
    if cond:
        con = connect()
        try:
            for cid in case_ids:
                fs = store.imported(cid)
                if not fs:
                    continue
                r = con.execute(f"SELECT count(*), min(start), max(start), arg_min(file_id, start), arg_min(line_no, start) FROM {src(fs)} WHERE {cond}", [value] * 3).fetchone()
                if r and r[0]:
                    subj = next((x for x in store.subjects(cid) if x["value"] == value), None)
                    hits.append({"case": cid, "count": int(r[0]), "first": _j(r[1]), "last": _j(r[2]), "cite": {"file_id": r[3], "line": r[4]},
                                 "subject": (subj or {}).get("label")})
        finally:
            con.close()
    else:
        low = q.lower()
        for c in store.cases():
            if c["id"] in case_ids and (low in c["id"].lower() or low in c["title"].lower() or low in str(c["body"].get("fir") or "").lower()):
                hits.append({"case": c["id"], "count": 0, "title": c["title"]})
    return {"kind": kind, "value": value, "hits": hits}
