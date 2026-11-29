"""Custom filter AST compiler, saved filters per officer/case team, and plain-words filter planner.

Security invariants:
- No raw SQL is ever accepted from any client. Conditions specify whitelisted field names and whitelisted
  operators, compiled into parameterized DuckDB SQL against Parquet columns.
- Saved filters respect case membership & role RBAC and write SHA-256 hash-chained audit events.
"""

from __future__ import annotations

import json
import re
import secrets
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import duckdb

from .. import state
from ..auditlog import audit
from . import store, towers

state.add_schema("""
CREATE TABLE IF NOT EXISTS v5_saved_filters (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'private',
  params_json TEXT NOT NULL DEFAULT '{}',
  ast_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS v5_saved_filters_case ON v5_saved_filters(case_id, updated_at);
""")

MAX_DEPTH = 5
MAX_NODES = 50


@dataclass(frozen=True)
class FieldSpec:
    kind: str  # phone | str | date | time | int | ip | bool | tower_place | weekday
    col: str
    ops: frozenset[str]


STR_OPS = frozenset({"is", "is_not", "in", "contains", "starts_with", "is_empty", "is_not_empty"})
NUM_OPS = frozenset({"is", "is_not", "between", "gt", "lt", "gte", "lte", "is_empty", "is_not_empty"})
DATE_OPS = frozenset({"is", "is_not", "between", "before", "after", "is_empty", "is_not_empty"})
TIME_OPS = frozenset({"is", "between", "before", "after"})
BOOL_OPS = frozenset({"is"})
WEEKDAY_OPS = frozenset({"is", "is_not", "in"})
PLACE_OPS = frozenset({"contains", "is", "is_not", "starts_with"})

SCHEMA: dict[str, FieldSpec] = {
    "target": FieldSpec("phone", "target", STR_OPS),
    "other": FieldSpec("phone", "other", STR_OPS),
    "direction": FieldSpec("str", "direction", frozenset({"is", "is_not", "in", "is_empty", "is_not_empty"})),
    "service": FieldSpec("str", "service", frozenset({"is", "is_not", "in", "is_empty", "is_not_empty"})),
    "date": FieldSpec("date", "start", DATE_OPS),
    "time": FieldSpec("time", "start", TIME_OPS),
    "weekday": FieldSpec("weekday", "start", WEEKDAY_OPS),
    "duration": FieldSpec("int", "duration", NUM_OPS),
    "cell_first": FieldSpec("str", "cell_first", STR_OPS),
    "cell_last": FieldSpec("str", "cell_last", STR_OPS),
    "tower_place": FieldSpec("tower_place", "bts_first", PLACE_OPS),
    "imei": FieldSpec("str", "imei", STR_OPS),
    "imsi": FieldSpec("str", "imsi", STR_OPS),
    "roaming": FieldSpec("str", "roaming", STR_OPS),
    "lrn_operator": FieldSpec("str", "lrn_operator", STR_OPS),
    "public_ip": FieldSpec("ip", "public_ip", STR_OPS),
    "public_port": FieldSpec("int", "public_port", NUM_OPS),
    "private_ip": FieldSpec("ip", "private_ip", STR_OPS),
    "private_port": FieldSpec("int", "private_port", NUM_OPS),
    "dest_ip": FieldSpec("ip", "dest_ip", STR_OPS),
    "dest_port": FieldSpec("int", "dest_port", NUM_OPS),
    "bytes_up": FieldSpec("int", "bytes_up", NUM_OPS),
    "bytes_down": FieldSpec("int", "bytes_down", NUM_OPS),
    "apn": FieldSpec("str", "apn", STR_OPS),
    "rat": FieldSpec("str", "rat", STR_OPS),
    "connection": FieldSpec("str", "connection", STR_OPS),
    "protocol": FieldSpec("str", "protocol", STR_OPS),
    "file_id": FieldSpec("str", "file_id", frozenset({"is", "is_not", "in"})),
    "raw": FieldSpec("str", "raw", frozenset({"contains", "starts_with"})),
    "damaged": FieldSpec("bool", "damaged", BOOL_OPS),
}


def _norm_phone(v: Any) -> str:
    s = re.sub(r"[\s+-]", "", str(v or "").strip())
    if re.fullmatch(r"91[6-9]\d{9}", s):
        return s[2:]
    if re.fullmatch(r"0[6-9]\d{9}", s):
        return s[1:]
    return s


def _parse_date(v: Any) -> str:
    s = str(v or "").strip()
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{4})", s)
    if m:
        s = f"{m[3]}-{m[2]}-{m[1]}"
    datetime.fromisoformat(s)
    return s[:10]


def _parse_time_mins(v: Any, allow_24: bool = False) -> int:
    s = str(v or "").strip()
    m = re.fullmatch(r"([01]?\d|2[0-4]):([0-5]\d)", s)
    if not m:
        raise ValueError(f"Invalid HH:MM time '{s}'.")
    h, mm = int(m[1]), int(m[2])
    if h == 24 and (not allow_24 or mm != 0):
        raise ValueError(f"Invalid HH:MM time '{s}'.")
    return h * 60 + mm


def _matching_place_cells(text: str) -> list[str]:
    tp = towers.parquet()
    if not tp.is_file() or not text.strip():
        return []
    con = duckdb.connect()
    try:
        rows = con.execute(
            f"SELECT DISTINCT cell_key FROM '{tp}' WHERE lower(coalesce(address, '')) LIKE ? OR cell_key LIKE ? LIMIT 500",
            [f"%{text.strip().lower()}%", f"%{re.sub(r'[^0-9A-Za-z]', '', text).upper()}%"],
        ).fetchall()
        return [str(r[0]) for r in rows if r[0]]
    finally:
        con.close()


def _compile_cond(node: dict[str, Any], alias: str) -> tuple[str, list[Any]]:
    field = str(node.get("field") or "").strip()
    op = str(node.get("operator") or "").strip()
    spec = SCHEMA.get(field)
    if spec is None:
        raise ValueError(f"Unknown filter field '{field}'.")
    if op not in spec.ops:
        raise ValueError(f"Operator '{op}' is not valid for field '{field}'.")

    a = f"{alias}." if alias else ""
    col_ref = f"cast({a}{spec.col} as varchar)" if spec.kind == "ip" else f"{a}{spec.col}"
    val = node.get("value")
    val2 = node.get("value2")

    if op == "is_empty":
        if spec.kind in ("int", "date", "time", "bool"):
            return f"({col_ref} IS NULL)", []
        return f"({col_ref} IS NULL OR length(trim(coalesce({col_ref}, ''))) = 0)", []
    if op == "is_not_empty":
        if spec.kind in ("int", "date", "time", "bool"):
            return f"({col_ref} IS NOT NULL)", []
        return f"({col_ref} IS NOT NULL AND length(trim(coalesce({col_ref}, ''))) > 0)", []

    if spec.kind == "bool":
        b = str(val or "").strip().lower() in ("1", "true", "yes")
        return f"(coalesce({col_ref}, FALSE) = ?)", [b]

    if spec.kind == "date":
        expr = f"{a}start::DATE"
        d1 = _parse_date(val)
        if op == "is":
            return f"({a}start IS NOT NULL AND {expr} = ?::DATE)", [d1]
        if op == "is_not":
            return f"({a}start IS NOT NULL AND {expr} != ?::DATE)", [d1]
        if op == "before":
            return f"({a}start IS NOT NULL AND {expr} < ?::DATE)", [d1]
        if op == "after":
            return f"({a}start IS NOT NULL AND {expr} > ?::DATE)", [d1]
        if op == "between":
            d2 = _parse_date(val2)
            lo, hi = (d1, d2) if d1 <= d2 else (d2, d1)
            return f"({a}start IS NOT NULL AND {expr} BETWEEN ?::DATE AND ?::DATE)", [lo, hi]

    if spec.kind == "time":
        hm = f"(hour({a}start) * 60 + minute({a}start))"
        m1 = _parse_time_mins(val)
        if op == "is":
            return f"({a}start IS NOT NULL AND {hm} = ?)", [m1]
        if op == "before":
            return f"({a}start IS NOT NULL AND {hm} < ?)", [m1]
        if op == "after":
            return f"({a}start IS NOT NULL AND {hm} >= ?)", [m1]
        if op == "between":
            m2 = _parse_time_mins(val2, allow_24=True)
            if m1 <= m2:
                return f"({a}start IS NOT NULL AND {hm} >= ? AND {hm} < ?)", [m1, m2]
            # Midnight-crossing time range (e.g. 22:00 to 02:00)
            return f"({a}start IS NOT NULL AND ({hm} >= ? OR {hm} < ?))", [m1, m2]

    if spec.kind == "weekday":
        expr = f"isodow({a}start)"
        if op in ("is", "is_not"):
            d = int(str(val or 0))
            if d < 1 or d > 7:
                raise ValueError("Weekday must be 1 to 7.")
            return f"({a}start IS NOT NULL AND {expr} {'=' if op == 'is' else '!='} ?)", [d]
        if op == "in":
            parts = [int(x.strip()) for x in (val if isinstance(val, list) else str(val or "").split(",")) if str(x).strip()]
            if not parts or any(x < 1 or x > 7 for x in parts):
                raise ValueError("Weekdays must be 1 to 7.")
            marks = ", ".join("?" for _ in parts)
            return f"({a}start IS NOT NULL AND {expr} IN ({marks}))", parts

    if spec.kind == "int":
        n1 = int(float(str(val)))
        if op == "is":
            return f"(coalesce({col_ref}, 0) = ?)", [n1]
        if op == "is_not":
            return f"(coalesce({col_ref}, 0) != ?)", [n1]
        if op == "gt":
            return f"(coalesce({col_ref}, 0) > ?)", [n1]
        if op == "gte":
            return f"(coalesce({col_ref}, 0) >= ?)", [n1]
        if op == "lt":
            return f"(coalesce({col_ref}, 0) < ?)", [n1]
        if op == "lte":
            return f"(coalesce({col_ref}, 0) <= ?)", [n1]
        if op == "between":
            n2 = int(float(str(val2)))
            lo_n, hi_n = min(n1, n2), max(n1, n2)
            return f"(coalesce({col_ref}, 0) BETWEEN ? AND ?)", [lo_n, hi_n]

    if spec.kind == "tower_place":
        s = str(val or "").strip()
        if not s:
            raise ValueError("Tower place text cannot be empty.")
        keys = _matching_place_cells(s)
        k1 = towers.KEY.format(c=f"{a}cell_first")
        if op in ("contains", "starts_with", "is"):
            base_cond = (
                f"contains(lower(coalesce({a}bts_first, '')), ?)"
                if op == "contains"
                else f"starts_with(lower(coalesce({a}bts_first, '')), ?)"
                if op == "starts_with"
                else f"lower(trim(coalesce({a}bts_first, ''))) = ?"
            )
            if keys:
                marks = ", ".join("?" for _ in keys)
                return f"({base_cond} OR {k1} IN ({marks}))", [s.lower(), *keys]
            return f"({base_cond})", [s.lower()]
        # is_not
        if keys:
            marks = ", ".join("?" for _ in keys)
            return f"(lower(trim(coalesce({a}bts_first, ''))) != ? AND ({k1} IS NULL OR {k1} NOT IN ({marks})))", [s.lower(), *keys]
        return f"(lower(trim(coalesce({a}bts_first, ''))) != ?)", [s.lower()]

    # phone | str | ip
    s_raw = str(val or "").strip()
    if op == "in":
        raw_list = val if isinstance(val, list) else str(val or "").split(",")
        vals = [_norm_phone(x) if spec.kind == "phone" else str(x).strip() for x in raw_list if str(x).strip()]
        if not vals:
            raise ValueError(f"List cannot be empty for '{field}'.")
        if field in ("direction", "service"):
            vals = [x.upper() for x in vals]
        marks = ", ".join("?" for _ in vals)
        return f"({col_ref} IN ({marks}))", vals

    if not s_raw:
        raise ValueError(f"Value required for '{field}'.")
    s_val = _norm_phone(s_raw) if spec.kind == "phone" else (s_raw.upper() if field in ("direction", "service") else s_raw)
    if op == "is":
        return f"({col_ref} = ?)", [s_val]
    if op == "is_not":
        return f"(coalesce({col_ref}, '') != ?)", [s_val]
    if op == "contains":
        return f"contains(lower(coalesce({col_ref}, '')), ?)", [s_raw.lower()]
    if op == "starts_with":
        return f"starts_with(lower(coalesce({col_ref}, '')), ?)", [s_raw.lower()]
    raise ValueError(f"Unsupported operator '{op}'.")


def validate_and_compile(ast: dict[str, Any], alias: str = "") -> tuple[str, list[Any]]:
    """Validate a structured filter AST and compile it to parameterized DuckDB SQL."""
    if not isinstance(ast, dict):
        raise ValueError("Filter rule must be an object.")
    counter = [0]

    def _walk(node: Any, depth: int) -> tuple[str, list[Any]]:
        if depth > MAX_DEPTH:
            raise ValueError(f"Filter nesting exceeds {MAX_DEPTH} levels.")
        if not isinstance(node, dict):
            raise ValueError("Each filter item must be an object.")
        counter[0] += 1
        if counter[0] > MAX_NODES:
            raise ValueError(f"Filter exceeds maximum {MAX_NODES} conditions.")
        kind = str(node.get("kind") or ("group" if "children" in node else "cond"))
        if kind == "cond":
            return _compile_cond(node, alias)
        if kind == "group":
            logic = str(node.get("op") or "AND").upper()
            if logic not in ("AND", "OR"):
                raise ValueError("Group operator must be AND or OR.")
            children = node.get("children") or []
            if not isinstance(children, list):
                raise ValueError("Group children must be a list.")
            if not children:
                return "TRUE", []
            sqls: list[str] = []
            all_args: list[Any] = []
            for ch in children:
                csql, cargs = _walk(ch, depth + 1)
                sqls.append(csql)
                all_args.extend(cargs)
            return "(" + f" {logic} ".join(sqls) + ")", all_args
        raise ValueError(f"Invalid filter node kind '{kind}'.")

    return _walk(ast, 0)


# Saved filters CRUD ------------------------------------------------------------------------------------------------


def _row_out(r: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": r["id"],
        "case_id": r["case_id"],
        "name": r["name"],
        "description": r.get("description") or "",
        "visibility": r["visibility"],
        "params": json.loads(r["params_json"] or "{}"),
        "ast": json.loads(r["ast_json"] or "{}"),
        "created_by": r["created_by"],
        "created_by_name": r.get("created_by_name") or r["created_by"],
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
    }


def list_saved(case_id: str, officer_id: str) -> list[dict[str, Any]]:
    rows = state.query(
        """SELECT * FROM v5_saved_filters
           WHERE case_id = ? AND (created_by = ? OR visibility = 'team')
           ORDER BY visibility DESC, updated_at DESC""",
        (case_id, officer_id),
    )
    return [_row_out(r) for r in rows]


def list_all_for_cases(case_ids: list[str], officer_id: str) -> list[dict[str, Any]]:
    if not case_ids:
        return []
    marks = ", ".join("?" for _ in case_ids)
    rows = state.query(
        f"""SELECT * FROM v5_saved_filters
            WHERE case_id IN ({marks}) AND (created_by = ? OR visibility = 'team')
            ORDER BY updated_at DESC LIMIT 60""",
        [*case_ids, officer_id],
    )
    return [_row_out(r) for r in rows]


def save_filter(
    case_id: str,
    officer_id: str,
    officer_name: str,
    device: str | None,
    name: str,
    description: str = "",
    visibility: str = "private",
    params: dict[str, Any] | None = None,
    ast: dict[str, Any] | None = None,
    fid: str | None = None,
) -> dict[str, Any]:
    clean_name = re.sub(r"\s+", " ", name.strip())[:80]
    if not clean_name:
        raise ValueError("Give the filter a name.")
    vis = "team" if visibility == "team" else "private"
    clean_ast = ast if isinstance(ast, dict) and ast else {}
    if clean_ast:
        validate_and_compile(clean_ast)
    clean_params = {str(k): str(v) for k, v in (params or {}).items() if v not in (None, "")}
    now = time.time()
    if fid:
        existing = state.one("SELECT * FROM v5_saved_filters WHERE id = ? AND case_id = ?", (fid, case_id))
        if not existing:
            raise KeyError("No such saved filter.")
        if existing["created_by"] != officer_id:
            raise PermissionError("Only the author can edit this saved filter.")
        state.execute(
            """UPDATE v5_saved_filters
               SET name = ?, description = ?, visibility = ?, params_json = ?, ast_json = ?, updated_at = ?
               WHERE id = ? AND case_id = ?""",
            (clean_name, description.strip()[:240], vis, json.dumps(clean_params), json.dumps(clean_ast), now, fid, case_id),
        )
        out_id = fid
    else:
        out_id = f"FLT-{secrets.token_hex(4).upper()}"
        state.execute(
            """INSERT INTO v5_saved_filters
               (id, case_id, name, description, visibility, params_json, ast_json, created_by, created_by_name, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (out_id, case_id, clean_name, description.strip()[:240], vis, json.dumps(clean_params), json.dumps(clean_ast),
             officer_id, officer_name, now, now),
        )
    audit(officer_id, "filter.saved", device, case=case_id, filter_id=out_id, name=clean_name, visibility=vis)
    saved = state.one("SELECT * FROM v5_saved_filters WHERE id = ?", (out_id,))
    return _row_out(saved or {"id": out_id, "case_id": case_id, "name": clean_name, "description": description, "visibility": vis,
                              "params_json": json.dumps(clean_params), "ast_json": json.dumps(clean_ast),
                              "created_by": officer_id, "created_by_name": officer_name, "created_at": now, "updated_at": now})


def delete_saved(case_id: str, fid: str, officer_id: str, is_supervisor: bool, device: str | None) -> dict[str, Any]:
    existing = state.one("SELECT * FROM v5_saved_filters WHERE id = ? AND case_id = ?", (fid, case_id))
    if not existing:
        raise KeyError("No such saved filter.")
    if existing["created_by"] != officer_id and not (is_supervisor and existing["visibility"] == "team"):
        raise PermissionError("Only the author or supervisor can delete this saved filter.")
    state.execute("DELETE FROM v5_saved_filters WHERE id = ? AND case_id = ?", (fid, case_id))
    audit(officer_id, "filter.deleted", device, case=case_id, filter_id=fid, name=existing["name"])
    return {"deleted": fid}


# Plain-words Filter Planner ----------------------------------------------------------------------------------------

_MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4,
    "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "august": 8, "sep": 9, "sept": 9,
    "september": 9, "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}


def plan_text(case_id: str, text: str) -> dict[str, Any]:
    """Convert plain-English / Hinglish officer text into validated Filter Builder AST conditions (previewed before apply)."""
    raw = text.strip()
    if not raw:
        raise ValueError("Describe the filter you want.")
    low = raw.lower()
    children: list[dict[str, Any]] = []
    notes: list[str] = []

    subs = store.subjects(case_id)
    num_subs = [s for s in subs if s["kind"] == "number"]
    matched_subs: list[str] = []

    # 1. Match subject codes S1..S9, V, complainant, suspect N
    for idx, s in enumerate(num_subs, 1):
        lbl = (s.get("label") or "").lower()
        code = "v" if ("complainant" in lbl or "victim" in lbl) else f"s{idx}"
        if re.search(rf"\b{re.escape(code)}\b", low) or (code == "v" and re.search(r"\b(complainant|victim)\b", low)) or (
            code.startswith("s") and re.search(rf"\bsuspect\s+{idx}\b", low)
        ):
            matched_subs.append(s["value"])
            notes.append(f"{code.upper()} ({s['value']})")

    # Direct phone numbers
    explicit_nums: list[str] = []
    for m in re.finditer(r"(?:\+?91[-\s]?)?\b([6-9]\d{4}[-\s]?\d{5})\b", raw):
        n = _norm_phone(m[1])
        if n not in matched_subs and n not in explicit_nums:
            explicit_nums.append(n)
            notes.append(f"Number {n}")

    if matched_subs:
        if len(matched_subs) == 1:
            children.append({
                "kind": "group",
                "op": "OR",
                "children": [
                    {"kind": "cond", "field": "target", "operator": "is", "value": matched_subs[0]},
                    {"kind": "cond", "field": "other", "operator": "is", "value": matched_subs[0]},
                ],
            })
        else:
            children.append({
                "kind": "group",
                "op": "OR",
                "children": [
                    {"kind": "cond", "field": "target", "operator": "in", "value": ",".join(matched_subs)},
                    {"kind": "cond", "field": "other", "operator": "in", "value": ",".join(matched_subs)},
                ],
            })
    for n in explicit_nums:
        children.append({
            "kind": "group",
            "op": "OR",
            "children": [
                {"kind": "cond", "field": "target", "operator": "is", "value": n},
                {"kind": "cond", "field": "other", "operator": "is", "value": n},
            ],
        })

    # 2. Direction & service
    if re.search(r"\b(outgoing|outbound|dialled|dialed|made|kiya)\b", low):
        children.append({"kind": "cond", "field": "direction", "operator": "is", "value": "OUT"})
        notes.append("Outgoing")
    elif re.search(r"\b(incoming|inbound|received)\b", low):
        children.append({"kind": "cond", "field": "direction", "operator": "is", "value": "IN"})
        notes.append("Incoming")

    if re.search(r"\b(sms|texts?|messages?)\b", low):
        children.append({"kind": "cond", "field": "service", "operator": "is", "value": "SMS"})
        notes.append("SMS")
    elif re.search(r"\b(video)\b", low):
        children.append({"kind": "cond", "field": "service", "operator": "is", "value": "VIDEO"})
        notes.append("Video")
    elif re.search(r"\b(ipdr|internet|data session)\b", low):
        children.append({"kind": "cond", "field": "service", "operator": "is", "value": "DATA"})
        notes.append("Data")
    elif re.search(r"\b(voice|calls?|called|baat)\b", low):
        children.append({"kind": "cond", "field": "service", "operator": "is", "value": "VOICE"})
        notes.append("Voice")

    # 3. Duration ("over 5 minutes", "under 10 sec", "missed")
    if re.search(r"\b(missed|zero duration|0 sec)\b", low):
        children.append({"kind": "cond", "field": "duration", "operator": "is", "value": "0"})
        notes.append("Zero duration")
    elif m_dur := re.search(r"\b(over|more than|longer than|above|>=?)\s+(\d+)\s*(min|minute|minutes|mins|sec|second|seconds|s|hr|hour|hours)\b", low):
        dur_num = int(m_dur[2])
        mult = 3600 if m_dur[3].startswith("h") else 60 if m_dur[3].startswith("m") else 1
        sec = dur_num * mult
        children.append({"kind": "cond", "field": "duration", "operator": "gt", "value": str(sec)})
        notes.append(f"Duration > {sec}s")
    elif m_dur := re.search(r"\b(under|less than|shorter than|below|<=?)\s+(\d+)\s*(min|minute|minutes|mins|sec|second|seconds|s)\b", low):
        dur_num = int(m_dur[2])
        mult = 60 if m_dur[3].startswith("m") else 1
        sec = dur_num * mult
        children.append({"kind": "cond", "field": "duration", "operator": "lt", "value": str(sec)})
        notes.append(f"Duration < {sec}s")

    # 4. Time of day (explicit HH:MM range or presets)
    def _to_24(h: str, mm: str, mer: str | None) -> str:
        hi = int(h)
        if mer:
            if mer.startswith("p") and hi < 12:
                hi += 12
            elif mer.startswith("a") and hi == 12:
                hi = 0
        return f"{hi:02d}:{(mm or '00'):0>2}"

    m_tr = re.search(
        r"\b(?:between|from)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:and|to|-)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b",
        low,
    )
    if m_tr:
        t1 = _to_24(m_tr[1], m_tr[2] or "00", m_tr[3])
        t2 = _to_24(m_tr[4], m_tr[5] or "00", m_tr[6])
        children.append({"kind": "cond", "field": "time", "operator": "between", "value": t1, "value2": t2})
        notes.append(f"Hours {t1} to {t2}")
    elif re.search(r"\b(night|raat|late night)\b", low):
        children.append({"kind": "cond", "field": "time", "operator": "between", "value": "22:00", "value2": "06:00"})
        notes.append("Night (22:00 to 06:00)")
    elif re.search(r"\b(morning|subah)\b", low):
        children.append({"kind": "cond", "field": "time", "operator": "between", "value": "06:00", "value2": "12:00"})
        notes.append("Morning (06:00 to 12:00)")
    elif re.search(r"\b(afternoon|dopahar)\b", low):
        children.append({"kind": "cond", "field": "time", "operator": "between", "value": "12:00", "value2": "17:00"})
        notes.append("Afternoon (12:00 to 17:00)")
    elif re.search(r"\b(evening|shaam)\b", low):
        children.append({"kind": "cond", "field": "time", "operator": "between", "value": "17:00", "value2": "22:00"})
        notes.append("Evening (17:00 to 22:00)")

    # 5. Dates (explicit DD-MM-YYYY / YYYY-MM-DD / month name)
    if m_dt := re.search(r"\b(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\b", raw):
        d = _parse_date(m_dt[1].replace("/", "-"))
        children.append({"kind": "cond", "field": "date", "operator": "is", "value": d})
        notes.append(f"Date {d}")
    else:
        for mname, mnum in _MONTHS.items():
            if re.search(rf"\bin\s+{mname}\b|\b{mname}\s+(\d{{4}})\b", low):
                ym = re.search(rf"\b{mname}\s+(\d{{4}})\b", low)
                yr = int(ym[1]) if ym else 2026
                last_day = 28 if mnum == 2 else 30 if mnum in (4, 6, 9, 11) else 31
                d1, d2 = f"{yr}-{mnum:02d}-01", f"{yr}-{mnum:02d}-{last_day:02d}"
                children.append({"kind": "cond", "field": "date", "operator": "between", "value": d1, "value2": d2})
                notes.append(f"Month {mname.title()} {yr}")
                break

    # 6. Tower places & Cell IDs
    if m_cell := re.search(r"\b(\d{3}-\d{2,3}-[0-9A-Za-z]+-[0-9A-Za-z]+)\b", raw):
        children.append({"kind": "cond", "field": "cell_first", "operator": "contains", "value": m_cell[1]})
        notes.append(f"Cell {m_cell[1]}")
    else:
        tp = towers.parquet()
        matched_place = ""
        if tp.is_file():
            con = duckdb.connect()
            try:
                addrs = [str(r[0]) for r in con.execute(f"SELECT DISTINCT address FROM '{tp}' WHERE address IS NOT NULL").fetchall()]
            finally:
                con.close()
            for addr in addrs:
                for token in [p.strip() for p in re.split(r"[,/]+", addr) if len(p.strip()) >= 4]:
                    if token.lower() != "ajmer" and not token.lower().startswith("synthetic") and token.lower() in low:
                        matched_place = token
                        break
                if matched_place:
                    break
            if not matched_place and "ajmer" in low:
                matched_place = "Ajmer"
        if not matched_place:
            if m_near := re.search(r"\b(?:near|at|tower|cell|area)\s+([A-Za-z][A-Za-z0-9 ]{2,28}?)(?:\s+(?:in|on|during|between|after|before|over|under|with)\b|$)", raw, re.I):
                matched_place = m_near[1].strip()
        if matched_place:
            children.append({"kind": "cond", "field": "tower_place", "operator": "contains", "value": matched_place})
            notes.append(f"Tower {matched_place}")

    # 7. IMEI / IP / Roaming
    if m_im := re.search(r"\b(\d{14,15})\b", raw):
        children.append({"kind": "cond", "field": "imei", "operator": "starts_with", "value": m_im[1][:14]})
        notes.append(f"IMEI {m_im[1][:14]}")
    if m_ip := re.search(r"\b(\d{1,3}(?:\.\d{1,3}){3})\b", raw):
        children.append({
            "kind": "group",
            "op": "OR",
            "children": [
                {"kind": "cond", "field": "public_ip", "operator": "is", "value": m_ip[1]},
                {"kind": "cond", "field": "dest_ip", "operator": "is", "value": m_ip[1]},
            ],
        })
        notes.append(f"IP {m_ip[1]}")
    if m_pt := re.search(r"\bport\s+(\d{1,5})\b", low):
        children.append({"kind": "cond", "field": "dest_port", "operator": "is", "value": m_pt[1]})
        notes.append(f"Port {m_pt[1]}")
    if re.search(r"\broaming\b", low):
        children.append({"kind": "cond", "field": "roaming", "operator": "is_not_empty", "value": ""})
        notes.append("Roaming")

    ast = {"kind": "group", "op": "AND", "children": children}
    if children:
        validate_and_compile(ast)
    return {
        "ast": ast,
        "summary": ", ".join(notes) if notes else "",
        "matched": len(children),
    }
