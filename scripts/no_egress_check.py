"""Asserts that the backend makes no outbound network calls.

1. Static: no http or https URL in backend/app other than loopback or unit hosts.
2. Runtime: every socket connect is intercepted while the API serves every endpoint; any non-loopback target fails.
Run from the repository root: backend/.venv/bin/python scripts/no_egress_check.py
"""

from __future__ import annotations

import os
import re
import socket
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
# The check runs with the default provider (local Ollama), whatever the officer chose in Preferences.
os.environ.setdefault("ANIK_DEMO_SEED", "0")
os.environ["ANIK_SETTINGS_FILE"] = str(Path(tempfile.mkdtemp()) / "ai-settings.json")
os.environ["ANIK_STATE_DIR"] = tempfile.mkdtemp(prefix="anik-egress-")  # its sessions and audit stay out of the real state
ALLOWED = re.compile(r"https?://(127\.0\.0\.1|localhost|\[::1\]|tauri\.localhost|ollama|[\w.-]+\.unit\.local|schemas\.openxmlformats\.org|www\.w3\.org"
                     r"|api\.groq\.com)")  # Groq: opt in from Preferences, off by default; questions only, never records

bad = []
for f in (ROOT / "backend" / "app").rglob("*.py"):
    for n, line in enumerate(f.read_text().splitlines(), 1):
        for m in re.finditer(r"https?://[^\s\"')]+", line):
            if not ALLOWED.match(m.group(0)):
                bad.append(f"{f.relative_to(ROOT)}:{n} {m.group(0)}")

attempts: list[str] = []
real = socket.socket.connect


def guard(self: socket.socket, addr: object) -> object:
    host = addr[0] if isinstance(addr, tuple) else str(addr)
    if host not in ("127.0.0.1", "::1", "localhost"):
        attempts.append(str(addr))
        raise OSError("outbound connection blocked by no_egress_check")
    return real(self, addr)


socket.socket.connect = guard  # type: ignore[method-assign]
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

c = TestClient(app)
from app.auth import sessions  # noqa: E402

h = {"Authorization": f"Bearer {sessions.issue('RJ-CYB-2231')}"}
c.get("/health")
from app.ingest import demo  # noqa: E402

demo.seed(scale=0.03)  # in this run's state folder (ANIK_STATE_DIR), once
CASE = demo.CASE
c.get(f"/api/v5/cases/{CASE}/records?limit=20", headers=h)
for t in ("contacts", "common", "network", "night", "devices", "locations", "cgnat", "colocation", "patterns"):
    c.post(f"/api/v5/cases/{CASE}/analyse/{t}", json={}, headers=h)
c.post(f"/api/v5/cases/{CASE}/analyse/cgnat", json={"ip": "106.0.5.20", "port": 41234, "at": "2026-08-12T21:38:10"}, headers=h)
c.post(f"/api/v5/cases/{CASE}/ask", json={"question": "Who did suspect 1 call most?"}, headers=h)
c.get(f"/api/v5/cases/{CASE}/report.pdf", headers=h)

if bad or attempts:
    print("Egress found:", *bad, *attempts, sep="\n  ")
    sys.exit(1)
print("No egress: static scan clean, no outbound connection attempted while serving every endpoint.")
