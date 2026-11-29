"""AI Inspector Pratap API (/api/v5/...). Every case endpoint checks membership and role on the unit server; page
context and marked items from the browser are re-checked against the case before use. Every question, plan, cited
row, page context and saved mark is written to the hash-chained audit log.

Roles: IO, AN and SV ask about records (the "ask" permission). Reviewers, auditors and administrators can use the
glossary and page guides only, which hold no case data."""

from __future__ import annotations

import json
import secrets
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import state
from ..auditlog import audit
from ..auth.permissions import Officer, allowed
from ..ingest import assist, glossary, pratap, store
from ..ingest.api import _need

state.add_schema("""
CREATE TABLE IF NOT EXISTS pratap_marks (id TEXT PRIMARY KEY, case_id TEXT NOT NULL, officer TEXT NOT NULL, items TEXT NOT NULL, note TEXT, path TEXT, at REAL);
""")


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = Field(default=None, max_length=40)
    context: dict[str, Any] | None = None
    drop: list[str] = Field(default_factory=list, max_length=10)
    files: list[str] | None = None
    operator: str | None = Field(default=None, max_length=30)


class ExplainIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    context: dict[str, Any] | None = None


class MarksIn(BaseModel):
    items: list[dict[str, Any]] = Field(max_length=200)
    note: str = Field(default="", max_length=2000)
    path: str = Field(default="", max_length=200)


def mount(app: Any, officer: Any) -> None:
    router = APIRouter(prefix="/api/v5")
    @router.post("/cases/{case_id}/pratap/ask")
    def ask(case_id: str, body: AskIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "ask", case_id)
        params: dict[str, Any] = {}
        if body.files:
            params["files"] = ",".join(f for f in body.files if f)[:2000]
        if body.operator:
            params["operator"] = body.operator
        try:
            r = pratap.ask(case_id, body.question, o.id, body.conversation_id, body.context, body.drop, params=params)
        except PermissionError as e:
            audit(o.id, "pratap.context.refused", o.device, case=case_id, reason=str(e))
            raise HTTPException(403, str(e)) from e
        audit(o.id, "pratap.question", o.device, case=case_id, conversation=r["conversation_id"], turn=r["turn"], question=r["question"][:500],
              plan=json.dumps({k: v for k, v in r["plan"].items() if not k.startswith("_")}, ensure_ascii=False, default=str)[:2000], layout=r["layout"], lang=r["lang"],
              routed_by=r["how"].get("by"), provider=r["how"].get("provider"), dataset_version=store.dataset_version(case_id),
              cited=[f"{p.get('file_id')}:{p.get('line')}" for p in r["proof"]["rows"][:50]], records_counted=r["proof"].get("count"),
              context=[c["label"] for c in r["context_used"]][:20], carried=[c["label"] for c in r["carried"]], validator=r.get("validator"))
        return r

    @router.post("/pratap/explain")
    def explain(body: ExplainIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        """Words, pages and how-to questions for any signed-in officer: no case data is read."""
        q = assist.clean(body.question)
        lang = assist.lang_of(q)
        ctx = {"path": str((body.context or {}).get("path") or "")[:200]}
        r = pratap.explain(q, lang, ctx, "")
        audit(o.id, "pratap.explain", o.device, question=q[:300], found=bool(r))
        if not r:
            return {"layout": "nothing", "lang": lang, "answer": ("यह प्रश्न केस खोलकर पूछें; रिकॉर्ड के बारे में उत्तर केस के अंदर मिलते हैं।" if lang == "hi"
                                                               else "Open a case to ask about records. Here I can explain words, pages and how to do things."),
                    "proof": {"rows": [], "count": 0}, "next": [], "limits": []}
        return {**r, "lang": lang, "proof": {"rows": [], "count": 0}, "next": [], "limits": []}

    @router.get("/cases/{case_id}/pratap/conversations")
    def conversations(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "ask", case_id)
        return pratap.conv_list(case_id, o.id)

    @router.get("/cases/{case_id}/pratap/conversations/{cid}")
    def conversation(case_id: str, cid: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "ask", case_id)
        c = pratap.conv_get(cid, case_id, o.id)
        if not c:
            raise HTTPException(404, "No such conversation.")
        return c

    @router.post("/cases/{case_id}/pratap/marks")
    def save_marks(case_id: str, body: MarksIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "annotation.write", case_id)
        ctx, used = pratap.check_context(case_id, {"path": body.path, "items": body.items})  # the same checks as a question
        mid = "PM-" + secrets.token_hex(5)
        state.execute("INSERT INTO pratap_marks (id, case_id, officer, items, note, path, at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                      (mid, case_id, o.id, json.dumps(ctx["items"], ensure_ascii=False), body.note, body.path, time.time()))
        audit(o.id, "pratap.marks.saved", o.device, case=case_id, id=mid, items=len(ctx["items"]), labels=[u["label"] for u in used][:20])
        return {"id": mid, "items": len(ctx["items"])}

    @router.get("/cases/{case_id}/pratap/marks")
    def list_marks(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "annotation.read", case_id)
        rows = state.query("SELECT id, officer, items, note, path, at FROM pratap_marks WHERE case_id = ? ORDER BY at DESC LIMIT 100", (case_id,))
        return [{**r, "items": json.loads(r["items"])} for r in rows]

    @router.get("/glossary")
    def glossary_all(o: Officer = Depends(officer)) -> dict[str, Any]:
        return glossary.data()

    @router.get("/cases/{case_id}/columns")
    def columns(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        """Every original column of the case's files with the glossary term it means (or none yet)."""
        _need(o, "case.read", case_id)
        heads = sorted({h for f in store.files(case_id) for h in (f.get("header") or [])})
        return {"columns": {h: glossary.term_for_column(h) for h in heads}, "normalised": glossary.NORMALISED}

    @router.get("/admin/glossary/missing")
    def missing(o: Officer = Depends(officer)) -> dict[str, Any]:
        """Operator columns in any case with no meaning yet: for the administrator to add to the glossary."""
        if not allowed(o, "admin.users"):
            raise HTTPException(403, "Administrators only.")
        heads = [h for c in store.cases() for f in store.files(c["id"]) for h in (f.get("header") or [])]
        return {"missing": glossary.missing(heads), "terms": len(glossary.data()["terms"])}

    app.include_router(router)
