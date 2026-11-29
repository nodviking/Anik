"""Case investigation boards stored on the unit server (SQLite) and auto-drafted from v5 Parquet data."""

from __future__ import annotations

import json
import secrets
import time
from typing import Any

from .. import state
from ..auditlog import audit
from . import analyses, query, store, towers
from .query import Scope, connect, src

state.add_schema("""
CREATE TABLE IF NOT EXISTS v5_boards (
  id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Working',
  frozen_by TEXT,
  created_by TEXT NOT NULL,
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  drafted INTEGER NOT NULL DEFAULT 0,
  state_json TEXT NOT NULL,
  versions_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (case_id, id)
);
CREATE INDEX IF NOT EXISTS v5_boards_case ON v5_boards(case_id, updated_at);
""")

GRID = 24


def _snap(v: float) -> int:
    return round(v / GRID) * GRID


def _fmt_dt(iso: str | None) -> str:
    if not iso:
        return ""
    return iso[:16].replace("T", " ")


def _row_to_board(r: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": r["id"],
        "caseId": r["case_id"],
        "title": r["title"],
        "status": r["status"],
        "frozenBy": r.get("frozen_by"),
        "createdBy": r["created_by"],
        "createdAt": int(r["created_at"] * 1000),
        "updatedAt": int(r["updated_at"] * 1000),
        "archived": bool(r["archived"]),
        "drafted": bool(r["drafted"]),
        "state": json.loads(r["state_json"]),
        "versions": json.loads(r["versions_json"] or "[]"),
    }


def _short_tag(sub: dict[str, Any], idx: int) -> str:
    lbl = (sub.get("label") or "").strip()
    import re
    m = re.match(r"^(?:Suspect|Subject)\s+([A-Za-z0-9]+)", lbl, re.I)
    if m:
        return f"S{m[1]}" if m[1].isdigit() else m[1][:3].upper()
    if lbl.lower().startswith(("complainant", "victim")):
        return "V"
    return f"N{idx + 1}"


def draft_from_data(case_id: str) -> dict[str, Any]:
    """Build a starter board layout directly from the case's imported records and analyses."""
    s = Scope(case_id)
    subjects = store.subjects(case_id)
    files = store.imported(case_id)
    cards: list[dict[str, Any]] = []
    lines: list[dict[str, Any]] = []

    if not files:
        return {"cards": cards, "lines": lines}

    num_subs = [x for x in subjects if x["kind"] == "number"][:6]
    inferred = False
    con = connect()
    try:
        fs = s.chosen()
        table_src = src(fs)
        if not num_subs:
            inferred = True
            top_rows = con.execute(
                f"SELECT target, count(*) n FROM {table_src} WHERE target IS NOT NULL AND length(trim(target)) > 0 AND service != 'DATA' GROUP BY 1 ORDER BY n DESC LIMIT 5"
            ).fetchall()
            num_subs = [{"value": r[0], "kind": "number", "label": f"Active number {i + 1}"} for i, r in enumerate(top_rows)]

        sub_vals = [sub["value"] for sub in num_subs]
        sub_set = set(sub_vals)
        sub_tags = {sub["value"]: _short_tag(sub, i) for i, sub in enumerate(num_subs)}

        stats_by: dict[str, tuple[Any, ...]] = {}
        direct_pairs: dict[tuple[str, str], tuple[int, Any, Any]] = {}
        cell_names: dict[str, str] = {}

        if sub_vals:
            marks = ", ".join("?" for _ in sub_vals)
            for r in con.execute(
                f"""SELECT target, count(*) ev,
                           count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')) calls,
                           count(*) FILTER (WHERE service = 'SMS') sms,
                           count(DISTINCT cell_first) FILTER (WHERE cell_first IS NOT NULL) tw,
                           min(start), max(start), arg_min(file_id, start), arg_min(line_no, start)
                    FROM {table_src} WHERE target IN ({marks}) GROUP BY 1""",
                sub_vals,
            ).fetchall():
                stats_by[r[0]] = r[1:]

            if len(sub_vals) >= 2:
                for r in con.execute(
                    f"""SELECT target, other, count(*) n, arg_min(file_id, start), arg_min(line_no, start)
                        FROM {table_src}
                        WHERE target IN ({marks}) AND other IN ({marks}) AND target != other AND service != 'DATA'
                        GROUP BY 1, 2""",
                    [*sub_vals, *sub_vals],
                ).fetchall():
                    pair = (min(r[0], r[1]), max(r[0], r[1]))
                    prev_n, pfid, pline = direct_pairs.get(pair, (0, r[3], r[4]))
                    direct_pairs[pair] = (prev_n + int(r[2]), pfid, pline)

        # Look up human-readable area names for cells
        for r in con.execute(
            f"SELECT r.cell_first, any_value(coalesce(nullif(trim(r.bts_first), ''), t.address, '')) "
            f"FROM {table_src} r {towers.join_sql('t', 'r.cell_first')} WHERE r.cell_first IS NOT NULL GROUP BY 1"
        ).fetchall():
            if r[1]:
                cell_names[r[0]] = str(r[1])
    finally:
        con.close()

    com = analyses.common(s, subjects=sub_vals if len(sub_vals) >= 2 else None, limit=25)
    devs = analyses.devices(s, limit=20)
    coloc = analyses.colocation(s, subjects=sub_vals if len(sub_vals) >= 2 else None, limit=50)

    col_w = 264
    x0 = 48

    # 1. Subject cards along the top row
    for i, sub in enumerate(num_subs):
        val = sub["value"]
        cid = f"subj-{val}"
        st_row = stats_by.get(val)
        ev, calls, sms, tw_cnt, t1, t2, cfid, cline = st_row if st_row else (0, 0, 0, 0, None, None, None, None)
        s1 = _fmt_dt(query._j(t1))[:10] if t1 else ""
        s2 = _fmt_dt(query._j(t2))[:10] if t2 else ""
        cites = [{"fileId": cfid, "row": int(cline)}] if cfid is not None and cline is not None else []
        title = sub.get("label") or f"Subject {i + 1}"
        cards.append({
            "id": cid,
            "kind": "subject",
            "x": _snap(x0 + i * col_w),
            "y": 24,
            "w": 240,
            "h": 176,
            "title": title,
            "lines": [
                val,
                f"{ev:,} records ({calls:,} calls, {sms:,} SMS)",
                f"{s1} to {s2}" if s1 and s2 else f"{tw_cnt} tower sites",
                f"{tw_cnt} tower sites" if s1 and s2 else "",
            ],
            "citations": cites,
            "ref": val,
        })

    # 2. Shared numbers on row 2 (prioritize real subscriber numbers over SMS shortcodes/headers)
    def _is_phone(num: str) -> bool:
        d = "".join(ch for ch in num if ch.isdigit())
        return len(d) >= 10

    raw_shared = com.get("numbers") or []
    real_shared = [x for x in raw_shared if _is_phone(x["number"])]
    shared = (real_shared or raw_shared)[:5]
    shared_x0 = _snap(x0 + max(0, (len(num_subs) - len(shared)) * col_w / 2)) if len(num_subs) > len(shared) else x0
    for i, item in enumerate(shared):
        num = item["number"]
        cid = f"shared-{num}"
        cite = item.get("cite")
        cites = [{"fileId": cite["file_id"], "row": cite["line"]}] if cite else []
        who = [w for w in (item.get("who") or []) if w in sub_set]
        cards.append({
            "id": cid,
            "kind": "shared",
            "x": _snap(shared_x0 + i * 240),
            "y": 240,
            "w": 216,
            "h": 96,
            "title": num,
            "lines": [
                f"Shared by {item['subjects']} subjects",
                f"{item['events']:,} records",
            ],
            "citations": cites,
            "ref": num,
        })
        per = item.get("per_subject") or {}
        for w in who:
            src_id = f"subj-{w}"
            lines.append({
                "id": f"l-{w}-{num}",
                "from": src_id,
                "to": cid,
                "label": f"{per.get(w, '')} events" if per.get(w) is not None else "calls",
                "citations": cites,
                "style": "call",
            })

    # 3. Direct links ONLY between subjects that actually communicated
    for (a_val, b_val), (cnt, fid, lno) in sorted(direct_pairs.items(), key=lambda kv: -kv[1][0])[:10]:
        cites = [{"fileId": fid, "row": int(lno)}] if fid is not None and lno is not None else []
        lines.append({
            "id": f"l-dir-{a_val}-{b_val}",
            "from": f"subj-{a_val}",
            "to": f"subj-{b_val}",
            "label": f"{cnt} direct",
            "citations": cites,
            "style": "call",
        })

    # 4. Row 3: Distinct co-locations (or top towers for tower-dump cases) + handset changes, packed cleanly
    bot_idx = 0
    seen_coloc: set[tuple[str, str, str]] = set()
    moments: list[dict[str, Any]] = []
    for m in coloc.get("moments") or []:
        key = (min(m["a"], m["b"]), max(m["a"], m["b"]), m["cell"])
        if key in seen_coloc:
            continue
        seen_coloc.add(key)
        moments.append(m)
        if len(moments) >= 2:
            break

    for i, m in enumerate(moments):
        cid = f"coloc-{i}-{m['cell']}"
        cites = []
        if m.get("cite_a"):
            cites.append({"fileId": m["cite_a"]["file_id"], "row": m["cite_a"]["line"]})
        if m.get("cite_b"):
            cites.append({"fileId": m["cite_b"]["file_id"], "row": m["cite_b"]["line"]})
        area = cell_names.get(m["cell"], f"Cell {m['cell']}")
        pa, pb = sub_tags.get(m["a"], m["a"]), sub_tags.get(m["b"], m["b"])
        cards.append({
            "id": cid,
            "kind": "place",
            "x": _snap(x0 + bot_idx * col_w),
            "y": 408,
            "w": 240,
            "h": 96,
            "title": area,
            "lines": [
                f"{pa} & {pb} · gap {m['minutes']} min",
                f"Cell {m['cell']} · {_fmt_dt(m['at_a'])}",
            ],
            "citations": cites,
            "ref": m["cell"],
        })
        for who in (m["a"], m["b"]):
            if who in sub_set:
                lines.append({"id": f"l-{cid}-{who}", "from": f"subj-{who}", "to": cid, "label": "same tower", "citations": cites, "style": "coloc"})
        bot_idx += 1

    if not moments:
        top_tw = query.records(s, view="towers", limit=2).get("groups") or []
        for i, tw in enumerate(top_tw[:2]):
            cid = f"tw-{i}-{tw['cell']}"
            area = tw.get("area") or f"Cell {tw['cell']}"
            cards.append({
                "id": cid,
                "kind": "place",
                "x": _snap(x0 + bot_idx * col_w),
                "y": 408,
                "w": 240,
                "h": 96,
                "title": area,
                "lines": [
                    f"{tw['events']:,} records · {tw.get('unique_numbers', len(tw.get('subjects', [])))} numbers",
                    f"Cell {tw['cell']}",
                ],
                "citations": [],
                "ref": tw["cell"],
            })
            for who in tw.get("subjects") or []:
                if who in sub_set:
                    lines.append({"id": f"l-{cid}-{who}", "from": f"subj-{who}", "to": cid, "label": "tower site", "citations": [], "style": "coloc"})
            bot_idx += 1

    # 5. Handset changes (prioritize subjects on board)
    all_handsets = sorted(
        devs.get("handset_changes") or [],
        key=lambda h: (0 if h["number"] in sub_set else 1, -int(h.get("count") or 0)),
    )[:2]
    for h in all_handsets:
        cid = f"dev-{h['number']}"
        latest = h["imeis"][-1] if h.get("imeis") else None
        cite = latest.get("cite_first") if latest else None
        cites = [{"fileId": cite["file_id"], "row": cite["line"]}] if cite else []
        tag = sub_tags.get(h["number"])
        cards.append({
            "id": cid,
            "kind": "device",
            "x": _snap(x0 + bot_idx * col_w),
            "y": 408,
            "w": 240,
            "h": 96,
            "title": f"Handset change ({tag})" if tag else "Handset change",
            "lines": [
                f"{h['number']}: {h['count']} IMEIs",
                f"Latest {latest['imei']}" if latest else "",
            ],
            "citations": cites,
            "ref": h["number"],
        })
        if h["number"] in sub_set:
            lines.append({"id": f"l-{cid}", "from": f"subj-{h['number']}", "to": cid, "label": "IMEI change", "citations": cites, "style": "device"})
        bot_idx += 1

    # 6. Case summary card placed cleanly in row 3 alongside places/devices
    cinfo = next((c for c in store.cases() if c["id"] == case_id), None)
    cards.append({
        "id": "summary-draft",
        "kind": "summary",
        "x": _snap(x0 + bot_idx * col_w),
        "y": 408,
        "w": 240,
        "h": 144,
        "title": cinfo["title"] if cinfo else case_id,
        "lines": [
            f"{len(files)} imported evidence files",
            f"{len(num_subs)} {'inferred active' if inferred else 'case'} numbers",
            f"{len(shared)} shared contacts · {len(direct_pairs)} direct links",
            f"{len(moments)} co-locations · {len(all_handsets)} handset changes",
        ],
        "citations": [],
    })
    return {"cards": cards, "lines": lines}


def ensure_default(case_id: str, by: str) -> None:
    if state.one("SELECT 1 FROM v5_boards WHERE case_id = ? LIMIT 1", (case_id,)):
        return
    if not store.imported(case_id):
        return
    create_board(case_id, by, from_data=True, title="Working diagram (auto-drafted)")


def list_boards(case_id: str, by: str = "system") -> dict[str, Any]:
    ensure_default(case_id, by)
    rows = state.query("SELECT * FROM v5_boards WHERE case_id = ? ORDER BY updated_at DESC", (case_id,))
    all_b = [_row_to_board(r) for r in rows]
    return {
        "boards": [b for b in all_b if not b["archived"]],
        "archived": [b for b in all_b if b["archived"]],
    }


def all_boards(case_ids: list[str], by: str = "system") -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    titles = {c["id"]: c["title"] for c in store.cases()}
    for cid in case_ids:
        ensure_default(cid, by)
        rows = state.query("SELECT * FROM v5_boards WHERE case_id = ? AND archived = 0 ORDER BY updated_at DESC", (cid,))
        for r in rows:
            out.append({"b": _row_to_board(r), "caseTitle": titles.get(cid, cid)})
    out.sort(key=lambda x: -x["b"]["updatedAt"])
    return out


def get_board(case_id: str, board_id: str, by: str = "system") -> dict[str, Any] | None:
    ensure_default(case_id, by)
    r = state.one("SELECT * FROM v5_boards WHERE case_id = ? AND id = ?", (case_id, board_id))
    return _row_to_board(r) if r else None


def create_board(case_id: str, by: str, from_data: bool = True, title: str | None = None) -> dict[str, Any]:
    existing = state.query("SELECT id FROM v5_boards WHERE case_id = ?", (case_id,))
    bid = f"B-{len(existing) + 1:02d}"
    while any(r["id"] == bid for r in existing):
        bid = f"B-{secrets.token_hex(2).upper()}"
    st = draft_from_data(case_id) if from_data else {"cards": [], "lines": []}
    now = time.time()
    ttl = title or (f"Working diagram {len(existing) + 1}" if from_data else f"Blank board {len(existing) + 1}")
    versions = [{"n": 1, "at": int(now * 1000), "by": by, "reason": "Drafted from case data" if from_data else "Blank board created", "state": st}]
    state.execute(
        "INSERT INTO v5_boards (id, case_id, title, status, created_by, created_at, updated_at, archived, drafted, state_json, versions_json) VALUES (?, ?, ?, 'Working', ?, ?, ?, 0, ?, ?, ?)",
        (bid, case_id, ttl, by, now, now, int(from_data), json.dumps(st), json.dumps(versions)),
    )
    audit(by, "board.created", None, case=case_id, board=bid, drafted=from_data)
    return get_board(case_id, bid, by)  # type: ignore[return-value]


def update_board(case_id: str, board_id: str, by: str, st: dict[str, Any], title: str | None = None, reason: str = "Edited", status: str | None = None) -> dict[str, Any]:
    cur = get_board(case_id, board_id, by)
    if not cur:
        raise KeyError("No such board.")
    now = time.time()
    versions = cur.get("versions") or []
    versions.append({"n": len(versions) + 1, "at": int(now * 1000), "by": by, "reason": reason, "state": st})
    versions = versions[-30:]
    new_title = title if title is not None else cur["title"]
    new_status = status if status is not None else cur["status"]
    state.execute(
        "UPDATE v5_boards SET title = ?, status = ?, updated_at = ?, state_json = ?, versions_json = ? WHERE case_id = ? AND id = ?",
        (new_title, new_status, now, json.dumps(st), json.dumps(versions), case_id, board_id),
    )
    audit(by, "board.updated", None, case=case_id, board=board_id, reason=reason)
    return get_board(case_id, board_id, by)  # type: ignore[return-value]


def duplicate_board(case_id: str, board_id: str, by: str) -> dict[str, Any]:
    cur = get_board(case_id, board_id, by)
    if not cur:
        raise KeyError("No such board.")
    existing = state.query("SELECT id FROM v5_boards WHERE case_id = ?", (case_id,))
    bid = f"B-{len(existing) + 1:02d}"
    now = time.time()
    st = cur["state"]
    ttl = f"{cur['title']} (copy)"
    versions = [{"n": 1, "at": int(now * 1000), "by": by, "reason": f"Duplicated from {board_id}", "state": st}]
    state.execute(
        "INSERT INTO v5_boards (id, case_id, title, status, created_by, created_at, updated_at, archived, drafted, state_json, versions_json) VALUES (?, ?, ?, 'Working', ?, ?, ?, 0, ?, ?, ?)",
        (bid, case_id, ttl, by, now, now, int(cur["drafted"]), json.dumps(st), json.dumps(versions)),
    )
    audit(by, "board.duplicated", None, case=case_id, board=bid, source=board_id)
    return get_board(case_id, bid, by)  # type: ignore[return-value]


def redraft_board(case_id: str, board_id: str, by: str) -> dict[str, Any]:
    st = draft_from_data(case_id)
    return update_board(case_id, board_id, by, st, reason="Re-drafted from case data")


def toggle_archive(case_id: str, board_id: str, by: str, archived: bool | None = None) -> dict[str, Any]:
    cur = get_board(case_id, board_id, by)
    if not cur:
        raise KeyError("No such board.")
    nxt = (not cur["archived"]) if archived is None else archived
    state.execute("UPDATE v5_boards SET archived = ?, updated_at = ? WHERE case_id = ? AND id = ?", (int(nxt), time.time(), case_id, board_id))
    audit(by, "board.archived" if nxt else "board.restored", None, case=case_id, board=board_id)
    return get_board(case_id, board_id, by)  # type: ignore[return-value]
