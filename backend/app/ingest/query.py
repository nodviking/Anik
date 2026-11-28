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

from . import store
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
    night_start: int = NIGHT[0]
    night_end: int = NIGHT[1]
    direction: str | None = None
    service: str | None = None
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
        for k in ("operator", "kind", "layout", "direction", "service", "subject", "number", "tower", "imei", "text"):
            v = p.get(k)
            if v not in (None, "", "all"):
                setattr(s, k, str(v).strip())
        s.date_from, s.date_to = p.get("from") or None, p.get("to") or None
        s.night = str(p.get("night", "")).lower() in ("1", "true", "yes")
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
        if self.direction:
            w.append(f"{a}direction = ?")
            args.append(self.direction.upper())
        if self.service:
            w.append(f"{a}service = ?")
            args.append(self.service.upper())
        for v, cols in ((self.subject, ("target", "other", "imei")), (self.number, ("target", "other"))):
            if v:
                n = norm_number(v)
                w.append("(" + " OR ".join(f"{a}{c} = ?" for c in cols) + ")")
                args += [n] * len(cols)
        if self.tower:
            w.append(f"({a}cell_first = ? OR {a}cell_last = ?)")
            args += [self.tower.upper()] * 2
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


def records(s: Scope, view: str = "normalised", offset: int = 0, limit: int = 100, sort: str = "file") -> dict[str, Any]:
    fs = s.chosen()
    limit = max(1, min(int(limit), 500))
    offset = max(0, int(offset))
    lays = layouts_in(s.case_id, fs)
    names = _names(fs)
    con = connect()
    try:
        w, args = s.where()
        total = con.execute(f"SELECT count(*) FROM {src(fs)} WHERE {w}", args).fetchone()[0]  # type: ignore[index]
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
