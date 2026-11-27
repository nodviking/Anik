"""TRINETRA unit server API (FastAPI). Runs behind Caddy with mutual TLS; outbound internet is blocked."""

from __future__ import annotations

import hashlib
import json
import os
import time
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel

from .ai import assistant, registry
from .auth.permissions import ROLES, Officer, allowed, break_glass, matrix

app = FastAPI(title="TRINETRA unit server", version="1.0.0", docs_url=None, redoc_url=None)
TRUSTED_PROXIES = set(os.environ.get("TRUSTED_PROXIES", "127.0.0.1,testclient").split(","))
DEV_OFFICERS: dict[str, tuple[tuple[str, ...], set[str]]] = {
    "RJ-CYB-2231": (("IO",), {"CR-2026-0142", "CR-2026-0131", "CR-2026-0160"}),
    "RJ-CYB-2417": (("IO",), {"CR-2026-0142"}),
    "RJ-CYB-3058": (("AN",), {"CR-2026-0142", "CR-2026-0131"}),
    "RJ-CYB-1102": (("SV",), set()),
    "RJ-CYB-2690": (("AD",), set()),
    "RJ-LGL-0412": (("RV",), {"CR-2026-0142"}),
    "RJ-AUD-0207": (("AU",), {"CR-2026-0142"}),
}

# hash chained audit log: h_n = SHA-256(h_(n-1) || event_n)
AUDIT: list[dict[str, Any]] = []


def audit(officer: str, event: str, device: str | None, **detail: Any) -> None:
    prev = AUDIT[-1]["hash"] if AUDIT else "0" * 64
    body = json.dumps({"at": time.time(), "officer": officer, "event": event, "device": device, **detail}, sort_keys=True, default=str)
    AUDIT.append({"body": body, "hash": hashlib.sha256((prev + body).encode()).hexdigest()})


def verify_chain() -> bool:
    prev = "0" * 64
    for e in AUDIT:
        if hashlib.sha256((prev + e["body"]).encode()).hexdigest() != e["hash"]:
            return False
        prev = e["hash"]
    return True


def officer(request: Request, x_officer_id: str = Header(...), x_client_cert_fingerprint: str | None = Header(None), x_client_cert_subject: str | None = Header(None)) -> Officer:
    """Session identity. The device identity headers are trusted only when the request comes from the TLS proxy."""
    if x_officer_id not in DEV_OFFICERS:
        raise HTTPException(401, "Sign in to continue.")
    from_proxy = (request.client.host if request.client else "") in TRUSTED_PROXIES
    if os.environ.get("TRINETRA_REQUIRE_DEVICE") == "1" and not (from_proxy and x_client_cert_fingerprint):
        raise HTTPException(401, "This computer has no valid device certificate.")
    roles, cases = DEV_OFFICERS[x_officer_id]
    return Officer(x_officer_id, roles, set(cases), device=(x_client_cert_subject or x_client_cert_fingerprint) if from_proxy else None)


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "ai": "model" if assistant.ollama_up() else "fallback", "audit_chain": verify_chain()}


@app.get("/api/permissions")
def permissions() -> dict[str, Any]:
    return {"roles": ROLES, "matrix": matrix()}


@app.get("/api/tools")
def tools(o: Officer = Depends(officer)) -> list[dict[str, Any]]:
    return registry.catalogue()


@app.post("/api/cases/{case_id}/tools/{name}")
def run_tool(case_id: str, name: str, params: dict[str, Any], o: Officer = Depends(officer)) -> dict[str, Any]:
    try:
        res = registry.run(o, case_id, name, params)
    except PermissionError as e:
        audit(o.id, "access.denied", o.device, case=case_id, tool=name)
        raise HTTPException(403, str(e)) from e
    except KeyError as e:
        raise HTTPException(404, str(e)) from e
    audit(o.id, "analysis.run", o.device, case=case_id, tool=name, rows=len(res.rows))
    return res.model_dump(mode="json")


class AskIn(BaseModel):
    question: str


@app.post("/api/cases/{case_id}/ask")
def ask(case_id: str, body: AskIn, o: Officer = Depends(officer)) -> dict[str, Any]:
    if not allowed(o, "ask", case_id):
        raise HTTPException(403, "Asking is open to case members with IO, AN or SV roles.")
    try:
        out = assistant.ask(o, case_id, body.question)
    except PermissionError as e:
        raise HTTPException(403, str(e)) from e
    audit(o.id, "assistant.answer", o.device, case=case_id, kind=out["kind"], mode=out["mode"])
    return out


@app.get("/api/cases/{case_id}/records/export")
def export_check(case_id: str, o: Officer = Depends(officer)) -> dict[str, str]:
    if not allowed(o, "records.export", case_id):
        raise HTTPException(403, "Your role cannot export raw rows.")
    audit(o.id, "records.export.allowed", o.device, case=case_id)
    return {"ok": "export allowed"}


class GrantIn(BaseModel):
    officer: str
    reason: str


@app.post("/api/cases/{case_id}/break-glass")
def grant(case_id: str, body: GrantIn, o: Officer = Depends(officer)) -> dict[str, Any]:
    try:
        g = break_glass(o, body.officer, case_id, body.reason)
    except (PermissionError, ValueError) as e:
        raise HTTPException(403 if isinstance(e, PermissionError) else 400, str(e)) from e
    audit(o.id, "breakglass.granted", o.device, case=case_id, to=body.officer, reason=body.reason)
    return {"until": g.until}


@app.get("/api/audit/verify")
def audit_verify(o: Officer = Depends(officer)) -> dict[str, Any]:
    if not allowed(o, "audit.read"):
        raise HTTPException(403, "Audit verification is open to administrators and auditors.")
    return {"ok": verify_chain(), "events": len(AUDIT)}
