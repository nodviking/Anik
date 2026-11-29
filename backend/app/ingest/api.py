"""v5 routes: cases on the unit server, chunked resumable upload (up to 5 GB per file), files with their quality
report, the column-mapping step, records in the normalised and original views, row detail, exports, analyses,
compare and the IPDR lookup. Every route checks role and case membership; every read is in the audit log."""

from __future__ import annotations

import json
import re
import secrets
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from .. import state
from ..auditlog import audit
from ..auth.permissions import Officer, allowed
from . import analyses, assist, boards, custody, filters, outcome, query, store, towers

router = APIRouter(prefix="/api/v5")
CASE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,40}$")


class CaseIn(BaseModel):
    id: str
    title: str
    members: list[list[str]] = []
    fir: str | None = None
    ps: str | None = None
    crime_head: str | None = None
    description: str | None = None
    authority: dict[str, str] | None = None  # requisition reference, date, authorised by


class UploadIn(BaseModel):
    name: str
    size: int
    sha256: str = "pending"


class MappingIn(BaseModel):
    fields: dict[str, str | None]
    operator: str = "Other"
    family: str = "cdr"
    date_order: str = "DMY"


class SubjectIn(BaseModel):
    value: str
    label: str = ""


class ColsPrefIn(BaseModel):
    kind: str = "cdr"
    hidden: list[str] = []
    widths: dict[str, int] = {}
    order: list[str] = []


class SavedFilterIn(BaseModel):
    id: str | None = None
    name: str
    description: str = ""
    visibility: str = "private"
    params: dict[str, Any] = {}
    ast: dict[str, Any] = {}


class PlanTextIn(BaseModel):
    text: str


def _need(o: Officer, action: str, case_id: str) -> None:
    if not CASE_RE.match(case_id):
        raise HTTPException(404, "No such case.")
    if not allowed(o, action, case_id):
        raise HTTPException(403, "You are not a member of this case, or your role does not allow this.")


def _params(request: Request) -> dict[str, Any]:
    return dict(request.query_params)


def mount(app: Any, officer: Any) -> None:
    @router.get("/next-case-number")
    def next_case_number(o: Officer = Depends(officer)) -> dict[str, str]:
        """The next free case number on the unit server (cases the officer cannot see are counted too)."""
        import re as _re
        year = time.strftime("%Y")
        nums = [int(m[1]) for c in store.cases() if (m := _re.fullmatch(rf"CR-{year}-(\d{{4}})", c["id"]))]
        return {"id": f"CR-{year}-{max([300, *nums]) + 1:04d}"}

    @router.post("/cases")
    def create_case(body: CaseIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        if "IO" not in o.roles and "SV" not in o.roles:
            raise HTTPException(403, "Only investigating officers and supervisors open cases.")
        if not CASE_RE.match(body.id):
            raise HTTPException(400, "Use letters, digits and dashes for the case number.")
        try:
            return store.create_case(body.id, body.title, o.id, body.model_dump())
        except ValueError as e:
            raise HTTPException(409, str(e)) from e

    @router.post("/cases/{case_id}/uploads")
    def start(case_id: str, body: UploadIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "evidence.upload", case_id)
        try:
            return store.start_upload(case_id, body.name, body.size, body.sha256.lower(), o.id)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/uploads/{uid}")
    def upload_state(uid: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        u = store.upload(uid)
        if not u:
            raise HTTPException(404, "No such upload.")
        _need(o, "evidence.upload", u["case_id"])
        return {k: u[k] for k in ("id", "name", "size", "chunk", "received", "status", "file_id")}

    @router.post("/uploads/{uid}/chunks/{n}")
    async def chunk(uid: str, n: int, request: Request, o: Officer = Depends(officer)) -> dict[str, Any]:
        u = store.upload(uid)
        if not u:
            raise HTTPException(404, "No such upload.")
        _need(o, "evidence.upload", u["case_id"])
        if u["created_by"] != o.id:
            raise HTTPException(403, "Only the officer who started this upload can continue it.")
        data = await request.body()
        try:
            return store.put_chunk(uid, n, data)
        except (KeyError, ValueError) as e:
            raise HTTPException(400, str(e)) from e

    @router.post("/uploads/{uid}/complete")
    def complete(uid: str, body: dict[str, Any] | None = None, o: Officer = Depends(officer)) -> dict[str, Any]:
        u = store.upload(uid)
        if not u:
            raise HTTPException(404, "No such upload.")
        _need(o, "evidence.upload", u["case_id"])
        try:
            return _public(store.complete_upload(uid, o.id, str((body or {}).get("sha256") or "") or None, (body or {}).get("provenance")))
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/cases/{case_id}/files")
    def files(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        return {"files": [_public(f) for f in store.files(case_id)], "subjects": store.subjects(case_id), "layouts": query.layouts_in(case_id),
                "limit_bytes": store.MAX_BYTES, "chunk": store.CHUNK, "dataset_version": store.dataset_version(case_id)}

    @router.get("/cases/{case_id}/files/{fid}")
    def file_detail(case_id: str, fid: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        f = store.file(fid)
        if not f or f["case_id"] != case_id:
            raise HTTPException(404, "No such file.")
        audit(o.id, "evidence.viewed", o.device, case=case_id, file_id=fid)
        return _public(f, full=True)

    @router.get("/cases/{case_id}/files/{fid}/custody")
    def custody_log(case_id: str, fid: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        f = store.file(fid)
        if not f or f["case_id"] != case_id:
            raise HTTPException(404, "No such file.")
        return {"file": _public(f, full=True), "log": custody.log(case_id, fid)}

    @router.post("/cases/{case_id}/files/{fid}/check-hash")
    def custody_check(case_id: str, fid: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        try:
            return custody.check_hash(case_id, fid, o.id, o.device)
        except KeyError as e:
            raise HTTPException(404, "No such file.") from e

    @router.get("/cases/{case_id}/files/{fid}/certificate.pdf")
    def certificate(case_id: str, fid: str, lang: str = "en", o: Officer = Depends(officer)) -> Response:
        _need(o, "section63.prepare", case_id)
        try:
            data = custody.certificate_pdf(case_id, fid, o.id, "hi" if lang == "hi" else "en")
        except KeyError as e:
            raise HTTPException(404, "No such file.") from e
        except ValueError as e:
            raise HTTPException(409, str(e)) from e
        return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fid}-section-63-draft.pdf"'})

    @router.post("/cases/{case_id}/files/{fid}/mapping")
    def mapping(case_id: str, fid: str, body: MappingIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "evidence.upload", case_id)
        f = store.file(fid)
        if not f or f["case_id"] != case_id:
            raise HTTPException(404, "No such file.")
        try:
            return store.save_mapping(fid, body.fields, body.operator, body.family, body.date_order, o.id)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/cases/{case_id}/subjects")
    def subjects(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "records.read", case_id)
        return store.subjects(case_id)

    @router.post("/cases/{case_id}/subjects")
    def add_subject(case_id: str, body: SubjectIn, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "evidence.upload", case_id)
        try:
            store.add_subject(case_id, body.value, body.label, o.id)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        return store.subjects(case_id)

    @router.post("/cases/{case_id}/subjects/remove")
    def remove_subject(case_id: str, body: SubjectIn, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "evidence.upload", case_id)
        store.remove_subject(case_id, body.value, o.id)
        return store.subjects(case_id)

    @router.get("/preferences/records-columns")
    def get_records_columns(kind: str = "cdr", o: Officer = Depends(officer)) -> dict[str, Any]:
        k = kind if kind in ("cdr", "ipdr", "tower", "mixed") else "cdr"
        pref = state.kv_get(f"prefs:{o.id}:records_cols:{k}", {"hidden": [], "widths": {}, "order": []})
        return {"kind": k, **(pref if isinstance(pref, dict) else {"hidden": [], "widths": {}, "order": []})}

    @router.put("/preferences/records-columns")
    def put_records_columns(body: ColsPrefIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        k = body.kind if body.kind in ("cdr", "ipdr", "tower", "mixed") else "cdr"
        clean_hidden = [c for c in body.hidden[:40] if re.fullmatch(r"[a-z_]{1,32}", c)]
        clean_widths = {c: max(60, min(int(w), 640)) for c, w in list(body.widths.items())[:40] if re.fullmatch(r"[a-z_]{1,32}", c)}
        clean_order = [c for c in body.order[:40] if re.fullmatch(r"[a-z_]{1,32}", c)]
        val = {"hidden": clean_hidden, "widths": clean_widths, "order": clean_order}
        state.kv_set(f"prefs:{o.id}:records_cols:{k}", val)
        return {"kind": k, **val}

    @router.get("/cases/{case_id}/filter-facets")
    def filter_facets(case_id: str, files: str | None = None, dedup: str = "0", o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "records.read", case_id)
        fs = [x for x in (files or "").split(",") if x and x != "all"] or None
        return query.filter_facets(case_id, fs, dedup.lower() in ("1", "true", "yes"))

    @router.get("/saved-filters")
    def saved_filters_all(o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        readable = [c["id"] for c in store.cases() if allowed(o, "records.read", c["id"])]
        return filters.list_all_for_cases(readable, o.id)

    @router.get("/cases/{case_id}/saved-filters")
    def saved_filters(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "records.read", case_id)
        return filters.list_saved(case_id, o.id)

    @router.post("/cases/{case_id}/saved-filters")
    def save_filter(case_id: str, body: SavedFilterIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "ask", case_id)
        try:
            return filters.save_filter(
                case_id, o.id, o.id, o.device,
                body.name, body.description, body.visibility, body.params, body.ast, body.id,
            )
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except PermissionError as e:
            raise HTTPException(403, str(e)) from e
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.delete("/cases/{case_id}/saved-filters/{fid}")
    def delete_saved_filter(case_id: str, fid: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "ask", case_id)
        try:
            return filters.delete_saved(case_id, fid, o.id, "SV" in o.roles, o.device)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except PermissionError as e:
            raise HTTPException(403, str(e)) from e

    @router.post("/cases/{case_id}/filters/plan-text")
    def plan_filter_text(case_id: str, body: PlanTextIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "records.read", case_id)
        try:
            return filters.plan_text(case_id, body.text)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/cases/{case_id}/records")
    def records(case_id: str, request: Request, view: str = "normalised", offset: int = 0, limit: int = 100, sort: str = "file", o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "records.read", case_id)
        p = _params(request)
        t = time.time()
        try:
            r = query.records(query.Scope.of(case_id, p), view, offset, limit, sort)
        except ValueError as e:
            raise HTTPException(400, f"A filter could not be read: {e}") from e
        r["ms"] = round((time.time() - t) * 1000)
        audit(o.id, "records.viewed", o.device, case=case_id, view=view, filters={k: v for k, v in p.items() if k not in ("offset", "limit")}, total=r["total"])
        return r

    @router.get("/cases/{case_id}/records/{fid}/{line}")
    def record(case_id: str, fid: str, line: int, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "records.read", case_id)
        try:
            r = query.row(case_id, fid, line)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        audit(o.id, "record.viewed", o.device, case=case_id, file_id=fid, line=line)
        return r

    @router.get("/cases/{case_id}/export")
    def export(case_id: str, request: Request, view: str = "normalised", format: str = "csv", sort: str = "file", o: Officer = Depends(officer)) -> FileResponse:  # noqa: A002
        _need(o, "records.export", case_id)
        p = _params(request)
        try:
            path, mime = query.export(query.Scope.of(case_id, p), view, "xlsx" if format == "xlsx" else "csv", sort)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        audit(o.id, "records.exported", o.device, case=case_id, view=view, format=format, filters=p)
        return FileResponse(path, media_type=mime, filename=f"{case_id}-records-{view}.{path.suffix[1:]}")

    @router.post("/cases/{case_id}/analyse/{name}")
    def analyse(case_id: str, name: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "analysis.run", case_id)
        t = time.time()
        try:
            s = query.Scope.of(case_id, body)
            r = analyses.home(s) if name == "home" else analyses.run(name, s, body)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        r["ms"] = round((time.time() - t) * 1000)
        fids = [f["id"] for f in r.get("files_used", [])]
        params = {k: v for k, v in body.items() if k != "files"}
        audit(o.id, "analysis.run", o.device, case=case_id, analysis=name, files=fids, params=params)
        if name in ("relay", "silence", "overlap", "territory"):
            audit(o.id, "analysis.view", o.device, case=case_id, analysis=name, files=fids)
            if body.get("threshold_changed") or any(k in body for k in ("relay_gap_min", "min_silence_min", "sync_window_min", "top_k")):
                audit(o.id, "analysis.threshold.changed", o.device, case=case_id, analysis=name, params=params)
        return r

    @router.post("/cases/{case_id}/timeline")
    def case_timeline(case_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "analysis.run", case_id)
        try:
            return analyses.timeline(query.Scope.of(case_id, body))
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/cases/{case_id}/activity")
    def case_activity(case_id: str, limit: int = 40, o: Officer = Depends(officer)) -> dict[str, Any]:
        """What was done in the case, newest first, for the activity panel. Auditors see it too (metadata only)."""
        _need(o, "case.read", case_id)
        from ..auditlog import AUDIT, _load
        if not AUDIT:
            _load()
        out = []
        for e in reversed(AUDIT):
            try:
                b = json.loads(e["body"])
            except ValueError:
                continue
            if b.get("case") != case_id:
                continue
            out.append({"at": b.get("at"), "officer": b.get("officer"), "event": b.get("event"), "file_id": b.get("file_id"),
                        "detail": {k: b[k] for k in ("analysis", "intent", "format", "lang", "finding", "rows", "line", "annotation_id", "route_code") if k in b}})
            if len(out) >= max(1, min(limit, 200)):
                break
        return {"events": out}

    @router.get("/cases/{case_id}/summary")
    def case_summary(case_id: str, lang: str = "en", o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "analysis.run", case_id)
        r = assist.case_summary(case_id, "hi" if lang == "hi" else "en")
        audit(o.id, "case.summary.viewed", o.device, case=case_id, lang=r["lang"])
        return r

    @router.post("/cases/{case_id}/explain/{view}")
    def explain(case_id: str, view: str, body: dict[str, Any], lang: str = "en", o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "analysis.run", case_id)
        try:
            r = assist.explain(case_id, view, body, "hi" if lang == "hi" else "en")
        except KeyError as e:
            raise HTTPException(404, "No such view.") from e
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        audit(o.id, "analysis.explained", o.device, case=case_id, analysis=view, files=[f["id"] for f in r["files_used"]])
        return r

    @router.post("/cases/{case_id}/compare")
    def compare(case_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "analysis.run", case_id)
        try:
            r = analyses.compare(case_id, list(body.get("sides") or []))
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        audit(o.id, "analysis.compare", o.device, case=case_id, sides=len(body.get("sides") or []))
        return r

    @router.get("/towers")
    def tower_list(q: str = "", limit: int = 100, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "reference.read"):
            raise HTTPException(403, "The tower list is open to investigating officers, analysts, supervisors and administrators.")
        return towers.search(q, max(1, min(limit, 500)))

    @router.post("/towers/upload")
    async def tower_upload(request: Request, name: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "reference.edit"):
            raise HTTPException(403, "Your role cannot change the tower list.")
        tmp = state.state_dir() / "towers" / f"upload-{secrets.token_hex(6)}"
        tmp.parent.mkdir(parents=True, exist_ok=True)
        size = 0
        try:
            with open(tmp, "wb") as fh:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > towers.MAX_BYTES:
                        raise HTTPException(413, "A tower list may be up to 200 MB.")
                    fh.write(chunk)
            return towers.stage(tmp, store.safe_name(name)[:120], o.id)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        finally:
            tmp.unlink(missing_ok=True)

    @router.post("/towers/map")
    def tower_map(body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "reference.edit"):
            raise HTTPException(403, "Your role cannot change the tower list.")
        try:
            return towers.import_staged(str(body.get("token") or ""), {k: (str(v) if v else None) for k, v in (body.get("mapping") or {}).items() if k in towers.FIELDS}, o.id)
        except KeyError as e:
            raise HTTPException(404, "That upload has expired. Choose the file again.") from e
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/search")
    def search(q: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        """Searching a number is itself sensitive: every search is in the audit log, by kind, with the value."""
        if not q.strip() or len(q) > 200:
            raise HTTPException(400, "Type a number, IMEI, IP address, cell ID or case.")
        ids = [c["id"] for c in store.cases() if allowed(o, "records.read", c["id"])]
        r = query.search(ids, q)
        titles = {c["id"]: c["title"] for c in store.cases()}
        for h in r["hits"]:
            h["title"] = titles.get(h["case"], h["case"])
        audit(o.id, "search.run", o.device, kind=r["kind"], value=r["value"], cases=len(r["hits"]))
        return r

    @router.get("/cases")
    def case_list(o: Officer = Depends(officer)) -> dict[str, Any]:
        """The cases this officer may open, with what each holds and when it was last worked on."""
        from ..auditlog import AUDIT, _load
        if not AUDIT:
            _load()
        touched: dict[str, float] = {}
        for e in reversed(AUDIT):
            try:
                cid = json.loads(e["body"]).get("case")
                at = json.loads(e["body"]).get("at")
            except ValueError:
                continue
            if cid and cid not in touched:
                touched[cid] = at or 0
        out = []
        for c in store.cases():
            if not allowed(o, "case.read", c["id"]):
                continue
            fs = store.files(c["id"])
            q = [f["quality"] for f in fs if f.get("quality")]
            found = outcome.list_(c["id"])
            members = store.members(c["id"])
            b = c["body"]
            out.append({"id": c["id"], "title": c["title"], "crime_head": b.get("crime_head"), "severity": b.get("severity"), "fir": b.get("fir"), "ps": b.get("ps"),
                        "lead": next((m[0] for m in members if m[1] == "Lead IO"), c["created_by"]), "mine": any(m[0] == o.id for m in members),
                        "files": len(fs), "rows": sum(x.get("rows", 0) for x in q), "waiting": sum(f["status"] in ("failed", "needs mapping") for f in fs),
                        "observations": sum(x["status"] == "observation" for x in found), "findings": sum(x["status"] == "finding" for x in found),
                        "created_at": c["created_at"], "last_at": touched.get(c["id"], c["created_at"])})
        out.sort(key=lambda x: -x["last_at"])
        return {"cases": out}

    @router.get("/home")
    def home(o: Officer = Depends(officer)) -> dict[str, Any]:
        """Home counts over the officer's cases on the unit server: cases needing action, observations to verify,
        files being read, and the case to continue."""
        mine = [c for c in store.cases() if allowed(o, "case.read", c["id"])]
        need, verify, busy = set(), 0, 0
        for c in mine:
            fs = store.files(c["id"])
            busy += sum(f["status"] in ("queued", "reading", "detecting") for f in fs)
            obs = [x for x in outcome.list_(c["id"]) if x["status"] == "observation"]
            if allowed(o, "finding.verify", c["id"]):
                verify += len(obs)
            if obs or any(f["status"] in ("failed", "needs mapping") for f in fs):
                need.add(c["id"])
        from ..auditlog import AUDIT, _load
        if not AUDIT:
            _load()
        ids = {c["id"] for c in mine}
        today: list[dict[str, Any]] = []
        touched: dict[str, float] = {}
        skip = {"records.viewed", "evidence.viewed", "analysis.run", "case.summary.viewed", "analysis.explained", "record.viewed"}
        for e in reversed(AUDIT):
            try:
                b = json.loads(e["body"])
            except ValueError:
                continue
            if b.get("case") not in ids:
                continue
            touched.setdefault(b["case"], b.get("at") or 0)
            if b.get("event") in skip or len(today) >= 6:
                continue
            today.append({"at": b.get("at"), "officer": b.get("officer"), "event": b.get("event"), "case": b["case"]})
            if len(today) >= 6 and len(touched) >= len(ids):
                break
        last = max(mine, key=lambda c: touched.get(c["id"], c["created_at"]), default=None)
        lq = [f["quality"] for f in store.files(last["id"]) if f.get("quality")] if last else []
        return {"cases": len(mine), "need_action": len(need), "to_verify": verify, "processing": busy, "today": today,
                "last": {"id": last["id"], "title": last["title"], "rows": sum(x.get("rows", 0) for x in lq), "files": len(lq), "at": touched.get(last["id"], last["created_at"])} if last else None}

    @router.get("/cases/{case_id}/overview")
    def overview(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        c = next((x for x in store.cases() if x["id"] == case_id), None)
        fs = store.files(case_id)
        q = [f["quality"] for f in fs if f.get("quality")]
        found = outcome.list_(case_id)
        return {"id": case_id, "title": c["title"] if c else case_id, "body": {k: v for k, v in (c["body"] if c else {}).items() if k != "members"},
                "members": store.members(case_id), "subjects": store.subjects(case_id) if allowed(o, "records.read", case_id) else [],
                "files": len(fs), "imported": sum(f["status"] == "imported" for f in fs), "waiting": sum(f["status"] in ("failed", "needs mapping") for f in fs),
                "rows": sum(x["rows"] for x in q), "first": min((x["first"] for x in q if x.get("first")), default=None), "last": max((x["last"] for x in q if x.get("last")), default=None),
                "operators": sorted({f["operator"] for f in fs if f["operator"]}), "observations": sum(x["status"] == "observation" for x in found), "findings": sum(x["status"] == "finding" for x in found),
                "dataset_version": store.dataset_version(case_id)}

    @router.post("/cases/{case_id}/ask")
    def ask(case_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "ask", case_id)
        q = str(body.get("question") or "").strip()
        if not q:
            raise HTTPException(400, "Type a question.")
        r = assist.ask(case_id, q[:1000], {k: v for k, v in body.items() if k != "question"})
        audit(o.id, "assistant.question", o.device, case=case_id, intent=r["intent"], lang=r["lang"], facts=len(r["facts"]), files=[f["id"] for f in r["files_used"]])
        return r

    @router.get("/cases/{case_id}/findings")
    def findings(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "case.read", case_id)
        return outcome.list_(case_id)

    @router.post("/cases/{case_id}/findings")
    def save_finding(case_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "finding.create", case_id)
        try:
            return outcome.create(case_id, str(body.get("text") or ""), list(body.get("facts") or []), str(body.get("source") or "assistant"), o.id)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.post("/cases/{case_id}/findings/{fid}/decide")
    def decide(case_id: str, fid: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "finding.verify", case_id)
        f = outcome.get(fid)
        if not f or f["case_id"] != case_id:
            raise HTTPException(404, "No such observation.")
        try:
            return outcome.decide(fid, o.id, bool(body.get("verify")), int(body.get("checked") or 0), str(body.get("note") or ""))
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.post("/cases/{case_id}/findings/{fid}/rows")
    def finding_rows(case_id: str, fid: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        _need(o, "records.read", case_id)
        f = outcome.get(fid)
        if not f or f["case_id"] != case_id:
            raise HTTPException(404, "No such observation.")
        return outcome.cited_rows(case_id, f["facts"])

    @router.get("/cases/{case_id}/report/draft")
    def report_draft(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        return outcome.draft(case_id)

    @router.post("/cases/{case_id}/report/draft")
    def report_draft_save(case_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "finding.create", case_id)
        return outcome.save_draft(case_id, body, o.id)

    @router.get("/cases/{case_id}/report.{fmt}")
    def report(case_id: str, fmt: str, lang: str = "en", o: Officer = Depends(officer)) -> Response:
        _need(o, "records.export", case_id)
        title = next((c["title"] for c in store.cases() if c["id"] == case_id), case_id)
        if fmt == "pdf":
            data, mime = outcome.report_pdf(case_id, title, o.id, "hi" if lang == "hi" else "en"), "application/pdf"
        elif fmt == "xlsx":
            data, mime = outcome.report_xlsx(case_id, title, "hi" if lang == "hi" else "en"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        else:
            raise HTTPException(404, "PDF or Excel only.")
        audit(o.id, "report.exported", o.device, case=case_id, format=fmt, bytes=len(data))
        return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{case_id}-draft-report.{fmt}"'})

    @router.get("/boards")
    def all_boards(o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        ids = [c["id"] for c in store.cases() if allowed(o, "case.read", c["id"])]
        return boards.all_boards(ids, o.id)

    @router.get("/cases/{case_id}/boards")
    def list_boards(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        data = boards.list_boards(case_id, o.id)
        data["mode"] = "edit" if allowed(o, "board.edit", case_id) else "read"
        return data

    @router.post("/cases/{case_id}/boards")
    def create_board(case_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "board.edit", case_id)
        return boards.create_board(case_id, o.id, bool(body.get("fromData", True)), body.get("title"))

    @router.get("/cases/{case_id}/boards/{board_id}")
    def get_board(case_id: str, board_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "case.read", case_id)
        b = boards.get_board(case_id, board_id, o.id)
        if not b:
            raise HTTPException(404, "No such board.")
        return {"b": b, "canEdit": bool(allowed(o, "board.edit", case_id)) and b["status"] != "Frozen", "canComment": bool(allowed(o, "case.read", case_id)), "me": {"id": o.id, "name": getattr(o, "name", o.id)}}

    @router.put("/cases/{case_id}/boards/{board_id}")
    def update_board(case_id: str, board_id: str, body: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "board.edit", case_id)
        try:
            return boards.update_board(case_id, board_id, o.id, body.get("state") or {"cards": [], "lines": []}, body.get("title"), str(body.get("reason") or "Edited"), body.get("status"))
        except KeyError as e:
            raise HTTPException(404, str(e)) from e

    @router.post("/cases/{case_id}/boards/{board_id}/redraft")
    def redraft_board(case_id: str, board_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "board.edit", case_id)
        try:
            return boards.redraft_board(case_id, board_id, o.id)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e

    @router.post("/cases/{case_id}/boards/{board_id}/duplicate")
    def duplicate_board(case_id: str, board_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "board.edit", case_id)
        try:
            return boards.duplicate_board(case_id, board_id, o.id)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e

    @router.post("/cases/{case_id}/boards/{board_id}/archive")
    def archive_board(case_id: str, board_id: str, body: dict[str, Any] | None = None, o: Officer = Depends(officer)) -> dict[str, Any]:
        _need(o, "board.edit", case_id)
        try:
            return boards.toggle_archive(case_id, board_id, o.id, None if not body else body.get("archived"))
        except KeyError as e:
            raise HTTPException(404, str(e)) from e

    app.include_router(router)


def _public(f: dict[str, Any], full: bool = False) -> dict[str, Any]:
    """A file as the page sees it. Paths on the unit server never leave it; the hash is on the file detail only."""
    keep = ("id", "case_id", "name", "size", "operator", "layout", "label", "family", "kind", "request", "status", "reason", "quality", "progress",
            "created_by", "created_at", "finished_at", "excluded", "header", "header_line", "provenance")
    out = {k: f.get(k) for k in keep}
    if full:
        out.update(sha256=f.get("sha256"), meta=f.get("meta"), preview=f.get("preview"), candidates=f.get("candidates"))
    else:
        out["preview_rows"] = len((f.get("preview") or {}).get("rows", []))
    return out
