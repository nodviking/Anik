"""ANIK unit server API (FastAPI). Runs behind Caddy with mutual TLS; outbound internet is blocked."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel

from . import security
from .ai import assistant, provider, registry
from .analytics import ps03_tools
from .auth.permissions import ROLES, Officer, allowed, break_glass, matrix

app = FastAPI(title="ANIK unit server", version="1.0.0", docs_url=None, redoc_url=None)

# Desktop app: the shell starts this server on 127.0.0.1 with a random port and a 256 bit token per launch, and the
# webview sends the token on every request. Without the token no other process on the machine can drive the API.
SESSION_TOKEN = os.environ.get("ANIK_SESSION_TOKEN", "")
DESKTOP_ORIGINS = {"tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"}


@app.middleware("http")
async def session_token(request: Request, call_next: Any) -> Any:
    from fastapi.responses import JSONResponse, Response

    origin = request.headers.get("origin", "")
    cors = {
        "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type, x-officer-id, x-anik-token, range",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "content-range, content-length, accept-ranges", "Vary": "Origin",
    } if origin in DESKTOP_ORIGINS else {}
    if request.method == "OPTIONS" and cors:
        return Response(status_code=204, headers=cors)
    # The offline basemap is reference data, not case data: map tiles and fonts are served without the token.
    public_map = request.method == "GET" and request.url.path.startswith("/maps/")
    if SESSION_TOKEN and not public_map and not hmac.compare_digest(request.headers.get("x-anik-token", ""), SESSION_TOKEN):
        return JSONResponse({"detail": "Session token required."}, status_code=401, headers=cors)
    resp = await call_next(request)
    for k, v in cors.items():
        resp.headers[k] = v
    return resp


# Offline basemap for the desktop app, served with range requests (PMTiles reads byte ranges).
if os.environ.get("ANIK_MAPS_DIR"):
    from fastapi.staticfiles import StaticFiles

    app.mount("/maps", StaticFiles(directory=os.environ["ANIK_MAPS_DIR"]), name="maps")
TRUSTED_PROXIES = set(os.environ.get("TRUSTED_PROXIES", "127.0.0.1,testclient").split(","))
DEV_OFFICERS: dict[str, tuple[tuple[str, ...], set[str]]] = {
    "RJ-CYB-2231": (("IO",), {"CR-2026-0142", "CR-2026-0131", "CR-2026-0160", "CR-2026-0214"}),
    "RJ-CYB-2417": (("IO",), {"CR-2026-0142", "CR-2026-0214"}),
    "RJ-CYB-3058": (("AN",), {"CR-2026-0142", "CR-2026-0131", "CR-2026-0214"}),
    "RJ-CYB-1102": (("SV",), set()),
    "RJ-CYB-1187": (("SV",), set()),
    "RJ-CYB-2690": (("AD",), set()),
    "RJ-LGL-0412": (("RV",), {"CR-2026-0142", "CR-2026-0214"}),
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
    if os.environ.get("ANIK_REQUIRE_DEVICE") == "1" and not (from_proxy and x_client_cert_fingerprint):
        raise HTTPException(401, "This computer has no valid device certificate.")
    roles, cases = DEV_OFFICERS[x_officer_id]
    return Officer(x_officer_id, roles, set(cases), device=(x_client_cert_subject or x_client_cert_fingerprint) if from_proxy else None)


EVAL_FILE = Path(os.environ.get("ANIK_EVAL_FILE", Path(__file__).resolve().parents[2] / "artifacts" / "ai_eval" / "latest.json"))


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, Any]:
    st = assistant.model_status()
    median = None
    if EVAL_FILE.is_file():
        try:
            median = json.loads(EVAL_FILE.read_text())["timing_ms"].get("answer_median")
        except (ValueError, KeyError):
            median = None
    return {"status": "ok", "ai": st["mode"], "model": st, "audit_chain": verify_chain(), "cases": sorted(registry.REGISTRY), "answer_median_ms": median}




# Installed app smoke test only: the page reports which route its test tour is on, so the script can capture the
# window at the right moment. Not available unless the app was launched with ANIK_TEST=1.
_TOUR: dict[str, Any] = {"route": None, "i": -1}


@app.post("/api/test/tour")
def tour_set(body: dict[str, Any]) -> dict[str, Any]:
    if os.environ.get("ANIK_TEST") != "1":
        raise HTTPException(404, "Not found.")
    _TOUR.update({k: v for k, v in body.items() if k in ("route", "i", "ack", "restored")})
    _TOUR["at"] = time.time()
    return _TOUR


@app.get("/api/test/tour")
def tour_get() -> dict[str, Any]:
    if os.environ.get("ANIK_TEST") != "1":
        raise HTTPException(404, "Not found.")
    return _TOUR


@app.get("/api/security/egress")
def security_egress(run: bool = False, o: Officer = Depends(officer)) -> dict[str, Any]:
    """No egress result for the Security page. run=true runs the check now (about ten seconds)."""
    return security.egress(run)


class ProviderIn(BaseModel):
    provider: str
    api_key: str | None = None


@app.get("/api/ai/provider")
def ai_provider_get(o: Officer = Depends(officer)) -> dict[str, Any]:
    return provider.public()


@app.post("/api/ai/provider")
def ai_provider_set(body: ProviderIn, o: Officer = Depends(officer)) -> dict[str, Any]:
    """Local Ollama (default) or gpt-oss-120b on Groq. The choice is audited; the key is never returned."""
    try:
        out = provider.save(body.provider, body.api_key)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    audit(o.id, "ai.provider.changed", o.device, provider=body.provider, key_changed=bool(body.api_key))
    return out


@app.post("/api/ai/provider/test")
def ai_provider_test(o: Officer = Depends(officer)) -> dict[str, Any]:
    return provider.groq_test()


@app.post("/api/ai/warm")
def ai_warm(o: Officer = Depends(officer)) -> dict[str, Any]:
    """Loads the local model before the first question. Any signed-in officer may trigger it; it reads no case data."""
    return assistant.warm()


@app.get("/api/ai/eval")
def ai_eval(o: Officer = Depends(officer)) -> dict[str, Any]:
    """Summary of the last model evaluation (tests/ai_eval/run_eval.py), for System health."""
    if not allowed(o, "health.read"):
        raise HTTPException(403, "System health is open to administrators and auditors.")
    if not EVAL_FILE.exists():
        return {}  # no evaluation run yet
    r = json.loads(EVAL_FILE.read_text())
    m, p, t = r["model_alone"], r["pipeline"], r["timing_ms"]
    return {"at": r["at"], "model": r["model"], "questions": r["questions"], "tool_choice": m["tool_choice"], "tool_choice_pct": m["tool_choice_pct"], "refusals": m["refusals"],
            "refusals_pct": m["refusals_pct"], "pipeline_tool_choice": p["tool_choice"], "pipeline_tool_choice_pct": p["tool_choice_pct"], "pipeline_refusals": p["refusals"],
            "pipeline_refusals_pct": p["refusals_pct"], "answer_mean_ms": t["answer_mean"], "tool_choice_mean_ms": t["tool_choice_mean"], "release_rule_met": p["release_rule_met"]}


@app.get("/api/permissions")
def permissions() -> dict[str, Any]:
    return {"roles": ROLES, "matrix": matrix()}


@app.get("/api/tools")
def tools(case: str = registry.FIXTURE, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
    try:
        return registry.catalogue(case)
    except KeyError as e:
        raise HTTPException(404, str(e)) from e


def _case_reader(o: Officer, case_id: str, action: str = "case.read") -> None:
    if case_id != ps03_tools.CASE_ID:
        raise HTTPException(404, f"Case {case_id} has no operator files on this server.")
    if not allowed(o, action, case_id):
        audit(o.id, "access.denied", o.device, case=case_id, action=action)
        raise HTTPException(403, "You are not a member of this case.")


@app.get("/api/cases/{case_id}/files")
def case_files(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
    """Case data: the operator files as received, with rows parsed and hashes checked against the manifest."""
    _case_reader(o, case_id)
    t0 = time.perf_counter()
    files = ps03_tools.case_files()
    audit(o.id, "case.files.viewed", o.device, case=case_id, files=len(files))
    return {"case": case_id, "files": files, "rows": sum(f["rows"] for f in files), "all_match": all(f["rows_match"] and f["hash_match"] for f in files), "ms": round((time.perf_counter() - t0) * 1000)}


@app.get("/api/cases/{case_id}/records")
def case_records(case_id: str, number: str | None = None, offset: int = 0, limit: int = 100, o: Officer = Depends(officer)) -> dict[str, Any]:
    _case_reader(o, case_id, "records.read")
    if offset < 0 or not 1 <= limit <= 1000:
        raise HTTPException(400, "limit must be 1 to 1000.")
    audit(o.id, "records.viewed", o.device, case=case_id, number=number, offset=offset)
    return ps03_tools.records(number, offset, limit)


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
    use_model: bool | None = None  # None: the model when Ollama is up, else the router


@app.post("/api/cases/{case_id}/route")
def route_only(case_id: str, body: AskIn, o: Officer = Depends(officer)) -> dict[str, Any]:
    """Tool choice only. The web client composes the answer from its own copy of the rows and validates it."""
    if not allowed(o, "ask", case_id):
        raise HTTPException(403, "Asking is open to case members with IO, AN or SV roles.")
    try:
        registry.tools_for(case_id)
    except KeyError as e:
        raise HTTPException(404, str(e)) from e
    c = assistant.choose(case_id, body.question, body.use_model)
    audit(o.id, "assistant.route", o.device, case=case_id, choice=c["choice"], by=c["by"], mode=c["mode"])
    return c


@app.post("/api/cases/{case_id}/ask")
def ask(case_id: str, body: AskIn, o: Officer = Depends(officer)) -> dict[str, Any]:
    if not allowed(o, "ask", case_id):
        raise HTTPException(403, "Asking is open to case members with IO, AN or SV roles.")
    try:
        out = assistant.ask(o, case_id, body.question, body.use_model)
    except PermissionError as e:
        raise HTTPException(403, str(e)) from e
    except (KeyError, ValueError) as e:
        raise HTTPException(404 if isinstance(e, KeyError) else 422, str(e)) from e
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
