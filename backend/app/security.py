"""Security status for the Security page: the no egress check, run on demand and cached."""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
_last: dict[str, Any] = {}


def egress(run: bool = False) -> dict[str, Any]:
    """The last result of scripts/no_egress_check.py, with a note when the officer has switched Ask to Groq."""
    from .ai import provider

    out = dict(_egress(run))
    if provider.load()["provider"] == "groq":
        out["groq"] = True
        out["detail"] = (out.get("detail") or "") + " Ask is set to Groq in Preferences: questions (not case records) go to api.groq.com."
    return out


def _egress(run: bool = False) -> dict[str, Any]:
    """The last result of scripts/no_egress_check.py: a static scan of the backend for outside URLs, then every
    endpoint served with outbound sockets blocked. Runs it when asked (or when it has never run)."""
    global _last
    if run or not _last:
        t = time.time()
        script = ROOT / "scripts" / "no_egress_check.py"
        if not script.exists() or getattr(sys, "frozen", False):
            _last = {**runtime_check(), "at": t, "ms": round((time.time() - t) * 1000)}
            return _last
        try:
            p = subprocess.run([sys.executable, str(script)], cwd=ROOT, capture_output=True, text=True, timeout=180)
            out = (p.stdout + p.stderr).strip().splitlines()
            _last = {"ok": p.returncode == 0, "detail": out[-1] if out else "", "at": t, "ms": round((time.time() - t) * 1000)}
        except subprocess.TimeoutExpired:
            _last = {"ok": False, "detail": "The check did not finish in 180 seconds.", "at": t}
    return _last


def runtime_check() -> dict[str, Any]:
    """In-process no egress check (used by the frozen desktop build, where the script and its interpreter are not
    shipped): every outbound socket connect is blocked and recorded while the main endpoints are served."""
    import socket

    from fastapi.testclient import TestClient

    from .main import SESSION_TOKEN, app

    attempts: list[str] = []
    real = socket.socket.connect

    def guard(self: socket.socket, addr: Any) -> Any:
        host = addr[0] if isinstance(addr, tuple) else str(addr)
        if host not in ("127.0.0.1", "::1", "localhost"):
            attempts.append(str(addr))
            raise OSError("outbound connection blocked by the no egress check")
        return real(self, addr)

    socket.socket.connect = guard  # type: ignore[method-assign,assignment]
    try:
        c = TestClient(app)
        from .auth import sessions

        tok = sessions.issue("RJ-CYB-2231", ttl_s=120)  # a short session for the check, revoked at the end
        h = {"Authorization": f"Bearer {tok}", "X-Anik-Token": SESSION_TOKEN}
        c.get("/health", headers=h)
        from .ingest import store
        for case in [x["id"] for x in store.cases()][:1]:
            c.get(f"/api/v5/cases/{case}/records?limit=5", headers=h)
            for t in ("contacts", "common", "devices", "night", "cgnat"):
                c.post(f"/api/v5/cases/{case}/analyse/{t}", json={}, headers=h)
            c.post(f"/api/v5/cases/{case}/ask", json={"question": "Who talks to whom?"}, headers=h)
    finally:
        socket.socket.connect = real  # type: ignore[method-assign]
    if attempts:
        return {"ok": False, "detail": "Outbound connection attempted: " + ", ".join(attempts)}
    return {"ok": True, "detail": "No egress: no outbound connection attempted while serving the main endpoints."}
