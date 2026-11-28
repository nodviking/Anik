"""Sign-in endpoints. The page never decides who is signed in: these set an HttpOnly, Secure, SameSite=Strict cookie
holding a signed session token. The desktop app, whose page runs on another origin, also receives the token in the
response body (only when it proves the per-launch desktop token) and sends it as a bearer token."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from . import legacy
from .auditlog import audit
from .auth import routes as route_access
from .auth import sessions
from .auth.officers import DEV_OFFICERS, DIRECTORY, LEAD_IO
from .auth.permissions import Officer

router = APIRouter()


class LoginIn(BaseModel):
    officer_id: str
    password: str


class CodeIn(BaseModel):
    code: str


class UnlockIn(BaseModel):
    password: str


class PasswordIn(BaseModel):
    current: str
    new: str


def token_of(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    return auth[7:].strip() if auth.lower().startswith("bearer ") else request.cookies.get(sessions.COOKIE)


def _set(resp: Response, token: str, ttl: int) -> None:
    resp.set_cookie(sessions.COOKIE, token, max_age=ttl, httponly=True, secure=True, samesite="strict", path="/")


def _desktop(request: Request, token: str) -> dict[str, str]:
    from .main import SESSION_TOKEN  # the middleware already checked it; only then may JavaScript hold the token
    return {"token": token} if SESSION_TOKEN else {}


def profile(oid: str) -> dict[str, Any]:
    roles, cases = DEV_OFFICERS[oid]
    return {"officer": {"id": oid, **DIRECTORY.get(oid, {"name": oid, "rank": "", "designation": ""})}, "roles": list(roles), "cases": sorted(cases),
            "lead_cases": sorted(c for c, o in LEAD_IO.items() if o == oid), "training": sessions.training_mode(), "routes": route_access.allowed(roles),
                "legacy": legacy.on()}


def mount(app: Any, officer: Any) -> None:
    @router.post("/api/auth/login")
    def login(body: LoginIn, request: Request, response: Response) -> dict[str, Any]:
        oid = body.officer_id.strip().upper()
        r = sessions.check_password(oid, body.password)
        audit(oid or "unknown", "auth.login." + ("ok" if r == "ok" else r), None)
        if r == "locked":
            raise HTTPException(423, "Too many attempts. Try again after 15 minutes or contact your unit administrator.")
        if r != "ok":
            raise HTTPException(401, "Officer ID or password is not correct.")
        tok = sessions.issue(oid, "password", sessions.PENDING_S)
        _set(response, tok, sessions.PENDING_S)
        return {"officer_id": oid, "methods": ["Authenticator app"], "training": sessions.training_mode(), **_desktop(request, tok)}

    @router.post("/api/auth/verify")
    def verify(body: CodeIn, request: Request, response: Response) -> dict[str, Any]:
        row = sessions.verify(token_of(request), "password")
        if not row:
            raise HTTPException(401, "Sign in again.")
        r = sessions.check_code(row["officer"], body.code)
        if r != "ok":
            audit(row["officer"], "auth.mfa.failed", None)
            if r == "restart":
                sessions.revoke(token_of(request))
                raise HTTPException(429, "Too many wrong codes. Sign in again.")
            raise HTTPException(401, "This code has expired or is not correct. Enter the new code from your app.")
        sessions.revoke(token_of(request))
        tok = sessions.issue(row["officer"], "full", sessions.FULL_S)
        _set(response, tok, sessions.FULL_S)
        audit(row["officer"], "auth.session.started", None)
        return {**profile(row["officer"]), **_desktop(request, tok)}

    @router.get("/api/auth/training-info")
    def training_info() -> dict[str, object]:
        """Training mode only: the training password and the training accounts for the sign-in page. 404 otherwise."""
        if not sessions.training_mode():
            raise HTTPException(404, "Not found.")
        label = {"IO": "IO", "AN": "Analyst", "SV": "Supervisor", "RV": "Legal reviewer", "AU": "Auditor", "AD": "Administrator"}
        return {"password": sessions.training_password(),
                "accounts": [{"id": oid, "label": f"{DIRECTORY[oid]['name']}, {label[roles[0]]}"} for oid, (roles, _) in DEV_OFFICERS.items() if oid in DIRECTORY]}

    @router.get("/api/auth/training-code")
    def training_code(request: Request) -> dict[str, str]:
        """Training mode only: the current code, so a trainee needs no phone. Never available otherwise."""
        if not sessions.training_mode():
            raise HTTPException(404, "Not found.")
        row = sessions.verify(token_of(request), "password")
        if not row:
            raise HTTPException(401, "Sign in again.")
        return {"code": sessions.totp_now(row["officer"])}

    @router.post("/api/auth/logout")
    def logout(request: Request, response: Response) -> dict[str, bool]:
        row = sessions.verify(token_of(request))
        sessions.revoke(token_of(request))
        response.delete_cookie(sessions.COOKIE, path="/", secure=True, httponly=True, samesite="strict")
        if row:
            audit(row["officer"], "auth.session.ended", None)
        return {"ok": True}

    @router.get("/api/me")
    def me(o: Officer = Depends(officer)) -> dict[str, Any]:
        return profile(o.id)

    @router.get("/api/directory")
    def directory(o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        """Colleagues as the page shows them: names, ranks and roles. No secrets."""
        return [{"id": k, **DIRECTORY.get(k, {}), "roles": list(DEV_OFFICERS[k][0])} for k in DEV_OFFICERS]

    # ---------------------------------------------------------------- what the page may hold, per role
    from pathlib import Path

    from fastapi.responses import PlainTextResponse

    from . import cases_meta, state
    from .analytics import ps03
    from .auth.permissions import allowed
    from .automation import casestore as cs

    @router.get("/api/cases")
    def cases_list(o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        return cases_meta.visible(o, allowed)

    def _originals(case_id: str) -> list[dict[str, Any]]:
        rows = state.query("SELECT name, sha256, size, operator, req, path FROM originals WHERE case_id = ? AND status = ? ORDER BY seen_at, name", (case_id, cs.IMPORTED))
        if rows:
            return rows
        if case_id == "CR-2026-0214":  # automation off: the shipped training files
            return [{"name": Path(p).name, "sha256": cs.sha256_file(Path(p)), "size": Path(p).stat().st_size, "operator": "", "req": "", "path": p} for p in ps03.default_files()]
        return []

    @router.get("/api/cases/{case_id}/originals")
    def originals(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        if not allowed(o, "records.read", case_id):
            audit(o.id, "access.denied", o.device, case=case_id, action="records.read originals")
            raise HTTPException(403, "Your role cannot read the operator files of this case.")
        return [{k: r[k] for k in ("name", "sha256", "size", "operator", "req")} for r in _originals(case_id)]

    @router.get("/api/cases/{case_id}/originals/{sha}/text", response_class=PlainTextResponse)
    def original_text(case_id: str, sha: str, o: Officer = Depends(officer)) -> str:
        if not allowed(o, "records.read", case_id):
            audit(o.id, "access.denied", o.device, case=case_id, action="records.read original")
            raise HTTPException(403, "Your role cannot read the operator files of this case.")
        r = next((x for x in _originals(case_id) if x["sha256"] == sha), None)
        if not r:
            raise HTTPException(404, "No such original in this case.")
        audit(o.id, "case.original.read", o.device, case=case_id, file=r["name"], sha256=sha)
        return Path(r["path"]).read_text(encoding="utf-8", errors="replace")

    REF = {"cell_master.csv", "lrn_operator_codes.csv"}

    @router.get("/api/reference-files/{name}", response_class=PlainTextResponse)
    def reference_file(name: str, o: Officer = Depends(officer)) -> str:
        if name not in REF or not allowed(o, "reference.read"):
            raise HTTPException(403 if name in REF else 404, "Reference lists are open to IOs, analysts, supervisors and administrators.")
        return (ps03.DATA / "04_reference" / name).read_text(encoding="utf-8")

    @router.post("/api/auth/password")
    def change_password(body: PasswordIn, o: Officer = Depends(officer)) -> dict[str, bool]:
        try:
            sessions.change_password(o.id, body.current, body.new)
        except ValueError as e:
            raise HTTPException(400, str(e)) from e
        audit(o.id, "account.password.changed", o.device)
        return {"ok": True}

    @router.post("/api/auth/unlock")
    def unlock(body: UnlockIn, o: Officer = Depends(officer)) -> dict[str, bool]:
        """The locked screen asks for the password again; checked here, never in the page."""
        r = sessions.check_password(o.id, body.password)
        audit(o.id, "auth.unlock." + ("ok" if r == "ok" else "failed"), o.device)
        if r != "ok":
            raise HTTPException(423 if r == "locked" else 401, "The password is not correct.")
        return {"ok": True}

    @router.post("/api/admin/users/{user_id}/temp-password")
    def temp_password(user_id: str, o: Officer = Depends(officer)) -> dict[str, str]:
        if not allowed(o, "admin.users"):
            raise HTTPException(403, "Only the unit administrator issues temporary passwords.")
        if user_id not in DEV_OFFICERS:
            raise HTTPException(404, "No such account.")
        pw = sessions.set_temporary_password(user_id)
        audit(o.id, "admin.user.temp_password", o.device, account=user_id)
        return {"password": pw}

    app.include_router(router)
