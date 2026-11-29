"""Live margin scribble and evidence highlighter API (/api/cases/{case_id}/annotations).

Annotations are strictly non-destructive metadata layered over Analyse and Records views. They never mutate
raw telecom records, datasetVersion, or analytical calculations. Every create, update, delete, and promotion
writes a SHA-256 hash-chained audit event.
"""

from __future__ import annotations

import json
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import state
from ..auditlog import audit
from ..auth.officers import DIRECTORY
from ..auth.permissions import Officer, allowed
from ..ingest import boards, outcome, store

state.add_schema("""
CREATE TABLE IF NOT EXISTS margin_annotations (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  dataset_version INTEGER NOT NULL,
  route_code TEXT NOT NULL,
  route_url TEXT NOT NULL,
  target_anchor_json TEXT NOT NULL,
  tag TEXT,
  note_text TEXT NOT NULL,
  show_leader_line INTEGER NOT NULL DEFAULT 1,
  created_by_json TEXT NOT NULL,
  created_at_ist TEXT NOT NULL,
  updated_at_ist TEXT,
  created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS margin_annotations_case ON margin_annotations(case_id, created_at);
""")

router = APIRouter(prefix="/api")
CASE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,40}$")
IST = timezone(timedelta(hours=5, minutes=30))

MarginTag = Literal["Check timing", "Verify link", "Tower gap", "Device swap", "Follow up"]
TargetKind = Literal["row", "chart-mark", "tower", "range"]


class CitationIn(BaseModel):
    fileId: str = Field(..., min_length=1, max_length=120)
    row: int = Field(..., ge=0)
    recordId: str | None = Field(default=None, max_length=120)


class TargetAnchorIn(BaseModel):
    kind: TargetKind
    selectorKey: str = Field(..., min_length=1, max_length=240)
    label: str = Field(..., min_length=1, max_length=240)
    citations: list[CitationIn] = Field(default_factory=list, max_length=32)


class AnnotationCreateIn(BaseModel):
    routeCode: str = Field(..., min_length=1, max_length=24)
    routeUrl: str = Field(..., min_length=1, max_length=600)
    targetAnchor: TargetAnchorIn
    tag: MarginTag | None = None
    noteText: str = Field(..., min_length=1, max_length=280)
    showLeaderLine: bool = True


class AnnotationUpdateIn(BaseModel):
    tag: MarginTag | None = None
    clearTag: bool = False
    noteText: str | None = Field(default=None, min_length=1, max_length=280)
    showLeaderLine: bool | None = None


class AnnotationPromoteIn(BaseModel):
    target: Literal["board", "finding"]
    boardId: str | None = Field(default=None, max_length=64)


def _now_ist() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def _need(o: Officer, action: str, case_id: str) -> None:
    if not CASE_RE.match(case_id):
        raise HTTPException(404, "No such case.")
    if not allowed(o, action, case_id):
        raise HTTPException(403, "You are not permitted to access margin annotations for this case.")


def _case_is_closed(case_id: str) -> bool:
    c = next((x for x in store.cases() if x["id"] == case_id), None)
    if not c:
        return False
    return str(c.get("body", {}).get("status") or "") in ("Closed", "Archived")


def _row_to_public(r: dict[str, Any], current_dv: int) -> dict[str, Any]:
    dv = int(r["dataset_version"])
    return {
        "id": r["id"],
        "caseId": r["case_id"],
        "datasetVersion": dv,
        "routeCode": r["route_code"],
        "routeUrl": r["route_url"],
        "targetAnchor": json.loads(r["target_anchor_json"]),
        "tag": r["tag"],
        "noteText": r["note_text"],
        "showLeaderLine": bool(r["show_leader_line"]),
        "createdBy": json.loads(r["created_by_json"]),
        "createdAtIst": r["created_at_ist"],
        "updatedAtIst": r["updated_at_ist"],
        "staleDataset": dv < current_dv,
    }


def _get_row(case_id: str, ann_id: str) -> dict[str, Any]:
    r = state.one("SELECT * FROM margin_annotations WHERE case_id = ? AND id = ?", (case_id, ann_id))
    if not r:
        raise HTTPException(404, "Margin annotation not found.")
    return r


def _wrap_lines(text: str, width: int = 28, max_lines: int = 3) -> list[str]:
    words = text.split()
    out: list[str] = []
    cur = ""
    for w in words:
        cand = f"{cur} {w}".strip() if cur else w
        if len(cand) <= width:
            cur = cand
        else:
            if cur:
                out.append(cur)
            cur = w[:width]
            if len(out) >= max_lines - 1:
                break
    if cur and len(out) < max_lines:
        out.append(cur)
    return out or [text[:width]]


def _find_matching_card(cards: list[dict[str, Any]], ann: dict[str, Any]) -> dict[str, Any] | None:
    anchor = ann["targetAnchor"]
    cites = anchor.get("citations") or []
    cite_pairs = {(c.get("fileId"), int(c.get("row", 0))) for c in cites if c.get("fileId")}
    hay = f"{anchor.get('selectorKey', '')} {anchor.get('label', '')}"
    tokens = set(re.findall(r"[A-Za-z0-9_+]{5,}", hay))
    tokens |= {t[-10:] for t in tokens if t.isdigit() and len(t) >= 10}

    for kind_pref in ("subject", "shared", "number", "place", "device"):
        for c in cards:
            if c.get("kind") != kind_pref:
                continue
            ref = str(c.get("ref") or "")
            if ref and (ref in tokens or ref in hay):
                return c
            for cc in c.get("citations") or []:
                if cc.get("fileId") and (cc.get("fileId"), int(cc.get("row", 0))) in cite_pairs:
                    return c
    return None


def _place_sticky_coords(cards: list[dict[str, Any]], target: dict[str, Any] | None) -> tuple[int, int]:
    w, h = 228, 128
    step = 24
    start_x = int(round(((target["x"] + target["w"] + 48) if target else 72) / step) * step)
    start_y = int(round((target["y"] if target else 432) / step) * step)

    def overlaps(x: int, y: int) -> bool:
        for c in cards:
            if x < c["x"] + c["w"] + 16 and x + w + 16 > c["x"] and y < c["y"] + c["h"] + 16 and y + h + 16 > c["y"]:
                return True
        return False

    for dy in range(0, 800, 144):
        for dx in (0, 264, -264):
            cx = max(24, start_x + dx)
            cy = max(24, start_y + dy)
            if not overlaps(cx, cy):
                return cx, cy
    max_y = max((c["y"] + c["h"] for c in cards), default=408)
    return max(24, start_x), int(round((max_y + 36) / step) * step)


def mount(app: Any, officer: Any) -> None:
    @router.get("/cases/{case_id}/annotations")
    def list_annotations(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "annotation.read", case_id)
        dv = store.dataset_version(case_id)
        rows = state.query("SELECT * FROM margin_annotations WHERE case_id = ? ORDER BY created_at DESC", (case_id,))
        can_write = allowed(o, "annotation.write", case_id) and not _case_is_closed(case_id)
        return {
            "annotations": [_row_to_public(r, dv) for r in rows],
            "datasetVersion": dv,
            "canWrite": can_write,
        }

    @router.post("/cases/{case_id}/annotations")
    def create_annotation(case_id: str, body: AnnotationCreateIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "annotation.write", case_id)
        if _case_is_closed(case_id):
            raise HTTPException(403, "This case is closed and read-only.")
        note_text = body.noteText.strip()
        if not note_text:
            raise HTTPException(400, "Enter a margin note before saving.")
        route_url = body.routeUrl.strip()
        if not route_url.startswith("/"):
            raise HTTPException(400, "Route URL must be an internal path.")

        role: Literal["IO", "AN"] = "IO" if "IO" in o.roles else "AN"
        author_name = DIRECTORY.get(o.id, {}).get("name", o.id)
        created_by = {"userId": o.id, "name": author_name, "role": role}
        dv = store.dataset_version(case_id)
        ann_id = "ann_" + secrets.token_hex(8)
        now_ist = _now_ist()
        anchor_dict = body.targetAnchor.model_dump(exclude_none=True)

        state.execute(
            """INSERT INTO margin_annotations
               (id, case_id, dataset_version, route_code, route_url, target_anchor_json, tag, note_text,
                show_leader_line, created_by_json, created_at_ist, updated_at_ist, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)""",
            (
                ann_id,
                case_id,
                dv,
                body.routeCode.strip()[:24],
                route_url[:600],
                json.dumps(anchor_dict),
                body.tag,
                note_text[:280],
                int(body.showLeaderLine),
                json.dumps(created_by),
                now_ist,
                time.time(),
            ),
        )
        audit(
            o.id,
            "annotation.created",
            o.device,
            case=case_id,
            annotation_id=ann_id,
            route_code=body.routeCode.strip()[:24],
            selector_key=body.targetAnchor.selectorKey[:120],
            citations=len(body.targetAnchor.citations),
        )
        return _row_to_public(_get_row(case_id, ann_id), dv)

    @router.patch("/cases/{case_id}/annotations/{ann_id}")
    def update_annotation(case_id: str, ann_id: str, body: AnnotationUpdateIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "annotation.read", case_id)
        if _case_is_closed(case_id):
            raise HTTPException(403, "This case is closed and read-only.")
        r = _get_row(case_id, ann_id)
        created_by = json.loads(r["created_by_json"])
        is_author = created_by.get("userId") == o.id and allowed(o, "annotation.write", case_id)
        is_sv = "SV" in o.roles
        if not (is_author or is_sv):
            raise HTTPException(403, "Only the note author or a supervisor can edit this margin annotation.")

        new_note = r["note_text"]
        if body.noteText is not None:
            stripped = body.noteText.strip()
            if not stripped:
                raise HTTPException(400, "Margin note text cannot be empty.")
            new_note = stripped[:280]

        new_tag = None if body.clearTag else (body.tag if body.tag is not None else r["tag"])
        new_leader = int(body.showLeaderLine) if body.showLeaderLine is not None else int(r["show_leader_line"])
        updated_ist = _now_ist()

        state.execute(
            "UPDATE margin_annotations SET tag = ?, note_text = ?, show_leader_line = ?, updated_at_ist = ? WHERE case_id = ? AND id = ?",
            (new_tag, new_note, new_leader, updated_ist, case_id, ann_id),
        )
        audit(
            o.id,
            "annotation.updated",
            o.device,
            case=case_id,
            annotation_id=ann_id,
            route_code=r["route_code"],
        )
        return _row_to_public(_get_row(case_id, ann_id), store.dataset_version(case_id))

    @router.delete("/cases/{case_id}/annotations/{ann_id}")
    def delete_annotation(case_id: str, ann_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "annotation.read", case_id)
        if _case_is_closed(case_id):
            raise HTTPException(403, "This case is closed and read-only.")
        r = _get_row(case_id, ann_id)
        created_by = json.loads(r["created_by_json"])
        is_author = created_by.get("userId") == o.id and allowed(o, "annotation.write", case_id)
        is_sv = "SV" in o.roles
        if not (is_author or is_sv):
            raise HTTPException(403, "Only the note author or a supervisor can delete this margin annotation.")

        state.execute("DELETE FROM margin_annotations WHERE case_id = ? AND id = ?", (case_id, ann_id))
        audit(
            o.id,
            "annotation.deleted",
            o.device,
            case=case_id,
            annotation_id=ann_id,
            route_code=r["route_code"],
        )
        return {"ok": True, "id": ann_id}

    @router.post("/cases/{case_id}/annotations/{ann_id}/promote")
    def promote_annotation(case_id: str, ann_id: str, body: AnnotationPromoteIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "annotation.write", case_id)
        if _case_is_closed(case_id):
            raise HTTPException(403, "This case is closed and read-only.")
        dv = store.dataset_version(case_id)
        ann = _row_to_public(_get_row(case_id, ann_id), dv)
        anchor = ann["targetAnchor"]
        cites = anchor.get("citations") or []

        if body.target == "board":
            board_list = boards.list_boards(case_id, o.id).get("boards") or []
            target_board = None
            if body.boardId:
                target_board = next((b for b in board_list if b["id"] == body.boardId and b["status"] != "Frozen"), None)
            if not target_board:
                target_board = next((b for b in board_list if b["status"] != "Frozen"), None)
            if not target_board:
                target_board = boards.create_board(case_id, o.id, from_data=bool(store.imported(case_id)), title="Working diagram")

            st = json.loads(json.dumps(target_board["state"]))
            cards: list[dict[str, Any]] = st.setdefault("cards", [])
            lines: list[dict[str, Any]] = st.setdefault("lines", [])
            match_card = _find_matching_card(cards, ann)
            nx, ny = _place_sticky_coords(cards, match_card)
            card_id = f"note-{ann_id[4:12]}-{secrets.token_hex(2)}"
            note_lines = _wrap_lines(ann["noteText"], width=28, max_lines=3)
            note_lines.append(f"{ann['routeCode']} · {anchor['label']}"[:30])
            cards.append({
                "id": card_id,
                "kind": "note",
                "x": nx,
                "y": ny,
                "w": 228,
                "h": 128,
                "title": ann.get("tag") or "Margin note",
                "lines": note_lines,
                "citations": cites,
                "ref": ann_id,
                "officerNote": True,
                "colour": "sticky",
            })
            if match_card:
                lines.append({
                    "id": f"l-{card_id}",
                    "from": card_id,
                    "to": match_card["id"],
                    "label": ann.get("tag") or "Margin note",
                    "citations": cites,
                    "dashed": True,
                    "style": "call",
                })
            boards.update_board(case_id, target_board["id"], o.id, st, reason=f"Pinned margin note {ann_id}")
            audit(
                o.id,
                "annotation.promoted",
                o.device,
                case=case_id,
                annotation_id=ann_id,
                target="board",
                board=target_board["id"],
                card=card_id,
                route_code=ann["routeCode"],
            )
            return {
                "ok": True,
                "target": "board",
                "boardId": target_board["id"],
                "cardId": card_id,
                "url": f"/cases/{case_id}/boards/{target_board['id']}",
            }

        facts: list[dict[str, Any]] = []
        for c in cites:
            fid = str(c.get("fileId") or "")
            if not fid:
                continue
            f = store.file(fid)
            fname = f["name"] if f else fid
            facts.append({
                "text": f"{anchor['label']} ({ann['routeCode']})",
                "cite": {"file_id": fid, "file": fname, "line": int(c.get("row") or 0)},
            })
        if not facts:
            raise HTTPException(400, "A finding draft requires at least one cited row.")
        statement = f"[{ann['routeCode']}] {ann['noteText']} ({anchor['label']})"
        finding = outcome.create(case_id, statement, facts, source=f"margin:{ann['routeUrl']}", by=o.id)
        audit(
            o.id,
            "annotation.promoted",
            o.device,
            case=case_id,
            annotation_id=ann_id,
            target="finding",
            finding=finding["id"],
            route_code=ann["routeCode"],
        )
        return {
            "ok": True,
            "target": "finding",
            "findingId": finding["id"],
            "url": f"/cases/{case_id}/findings",
        }

    app.include_router(router)
