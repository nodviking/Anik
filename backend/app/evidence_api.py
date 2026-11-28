"""Add evidence on the unit server (security item 5, demo gap): a file the officer adds in Evidence goes through the
same intake job as a file dropped into the intake folder (hash, write-once original, saved format, date check,
duplicate check, new dataset version), so the refresh, What changed, watchlists and the briefing follow it the same way.
The body is the file itself; the page sends the SHA-256 it computed, and the file is refused when the two differ."""

from __future__ import annotations

import hashlib
import re
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request

from .auditlog import audit
from .auth.permissions import Officer, allowed
from .automation import casestore as cs
from .automation.intake import STATION
from .ingest.store import MAX_BYTES  # noqa: E402  5 GB per file unless ANIK_MAX_UPLOAD_GB says otherwise
from .jobs import runner

router = APIRouter()


def mount(app: Any, officer: Any) -> None:
    @router.post("/api/cases/{case_id}/evidence", status_code=202)
    async def add_evidence(case_id: str, name: str, sha256: str, request: Request, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "evidence.upload", case_id):
            raise HTTPException(403, "Only investigating officers and analysts who are members of the case can add files.")
        safe = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip(". ") or "file"
        d = cs.case_dir(case_id) / "added"
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / f".{int(time.time() * 1000)}_{safe}.part"
        h, size = hashlib.sha256(), 0
        with tmp.open("wb") as fh:  # streamed to disk and hashed on the way: the file is never held in memory
            async for part in request.stream():
                size += len(part)
                if size > MAX_BYTES:
                    fh.close()
                    tmp.unlink(missing_ok=True)
                    raise HTTPException(413, f"The file is larger than {MAX_BYTES // 1024**3} GB.")
                h.update(part)
                fh.write(part)
        got = h.hexdigest()
        if not size:
            tmp.unlink(missing_ok=True)
            raise HTTPException(400, "The file is empty.")
        if got != sha256.lower():
            tmp.unlink(missing_ok=True)
            raise HTTPException(400, "The file changed during transfer. Please try again.")
        p = d / f"{int(time.time() * 1000)}_{got[:12]}_{safe}"
        tmp.rename(p)
        seen = time.time()
        job = runner.enqueue("intake.file", on_behalf=o.id, trigger=f"Add evidence: {safe}", case_id=case_id,
                             inputs={"path": str(p), "name": safe, "sha256": got, "size": size, "seen_at": seen, "placed_by": f"Add evidence by {o.id}",
                                     "station": STATION, "manual": True}, key=f"added:{case_id}:{got}:{seen}")
        audit(o.id, "evidence.added", o.device, case=case_id, file=safe, sha256=got, job=job["id"])
        return {"job_id": job["id"], "sha256": got}

    app.include_router(router)
