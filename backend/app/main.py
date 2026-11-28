"""ANIK unit server API (FastAPI). Runs behind Caddy with mutual TLS; outbound internet is blocked."""

from __future__ import annotations

import asyncio
import hmac
import json
import os
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel

from . import security
from .ai import assistant, provider, registry
from .analytics import ps03_tools
from .auth.permissions import ROLES, Officer, allowed, break_glass, matrix


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Starts the automation worker (job runner, intake polling, scheduler) unless ANIK_AUTOMATION=0."""
    task = None
    if os.environ.get("ANIK_DEMO_SEED", "1") != "0":  # the synthetic demo case, through the v5 importer (once)
        import threading

        from .ingest import demo
        threading.Thread(target=demo.seed, daemon=True, name="v5-demo-seed").start()
    if os.environ.get("ANIK_AUTOMATION", "1") != "0":
        from .jobs import worker
        task = asyncio.create_task(worker.loop())
    yield
    if task:
        task.cancel()


# No public API schema or docs (security item 4): a signed-in administrator reads /api/admin/openapi.json.
app = FastAPI(title="ANIK unit server", version="1.0.0", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)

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
from .auditlog import AUDIT, audit, verify_chain  # noqa: E402  (re-exported for callers and tests)
from .auth.officers import DEV_OFFICERS  # noqa: E402

__all__ = ["AUDIT", "DEV_OFFICERS", "app", "audit", "verify_chain"]


def officer(request: Request, x_client_cert_fingerprint: str | None = Header(None), x_client_cert_subject: str | None = Header(None)) -> Officer:
    """The signed-in officer, only from a verified session (cookie or desktop bearer token). No header a client can set
    says who the officer is. The device identity headers are trusted only when the request comes from the TLS proxy."""
    from .auth import sessions
    from .auth_api import token_of

    row = sessions.verify(token_of(request))
    if not row:
        raise HTTPException(401, "Sign in to continue.")
    from_proxy = (request.client.host if request.client else "") in TRUSTED_PROXIES
    if os.environ.get("ANIK_REQUIRE_DEVICE") == "1" and not (from_proxy and x_client_cert_fingerprint):
        raise HTTPException(401, "This computer has no valid device certificate.")
    from .ingest import store as v5store

    roles, cases = DEV_OFFICERS[row["officer"]]
    return Officer(row["officer"], roles, set(cases) | v5store.member_cases(row["officer"]), device=(x_client_cert_subject or x_client_cert_fingerprint) if from_proxy else None)


EVAL_FILE = Path(os.environ.get("ANIK_EVAL_FILE", Path(__file__).resolve().parents[2] / "artifacts" / "ai_eval" / "latest.json"))


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, str]:
    """Public: only that the server is up. Details are for a signed-in administrator (/api/health/detail)."""
    return {"status": "ok"}


def _median() -> float | None:
    if not EVAL_FILE.is_file():
        return None
    try:
        v = json.loads(EVAL_FILE.read_text())["timing_ms"].get("answer_median")
        return float(v) if v is not None else None
    except (ValueError, KeyError):
        return None


# what any signed-in officer may know about the model: whether Ask can use it, which model, local or external
_STATUS_KEYS = ("mode", "up", "installed", "loaded", "loaded_until", "external", "provider", "model", "digest")


@app.get("/api/status")
def status(o: Officer = Depends(officer)) -> dict[str, Any]:
    st = assistant.model_status()
    return {"status": "ok", "ai": st["mode"], "model": {k: st[k] for k in _STATUS_KEYS if k in st}, "cases": sorted(registry.REGISTRY), "answer_median_ms": _median()}


@app.get("/api/admin/openapi.json")
def openapi_for_admin(o: Officer = Depends(officer)) -> dict[str, Any]:
    if "AD" not in o.roles:
        raise HTTPException(403, "The API description is for the unit administrator.")
    from fastapi.openapi.utils import get_openapi
    return get_openapi(title=app.title, version=app.version, routes=app.routes)


@app.get("/api/health/detail")
def health_detail(o: Officer = Depends(officer)) -> dict[str, Any]:
    if "AD" not in o.roles:
        raise HTTPException(403, "Detailed health is for the unit administrator.")
    st = assistant.model_status()
    return {"status": "ok", "ai": st["mode"], "model": st, "audit_chain": verify_chain(), "cases": sorted(registry.REGISTRY), "answer_median_ms": _median()}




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
def permissions(o: Officer = Depends(officer)) -> dict[str, Any]:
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


from . import api_automation  # noqa: E402

api_automation.mount(app, officer)

from . import auth_api  # noqa: E402

auth_api.mount(app, officer)

from . import evidence_api  # noqa: E402

evidence_api.mount(app, officer)

from .ingest import api as v5_api  # noqa: E402

v5_api.mount(app, officer)
