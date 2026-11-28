"""make ai: is the model reachable, and does one question route through it? Signs in as the training administrator
and IO with sessions issued from the unit server's own state (run on the unit server host only), never with a header."""

import json
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.auth import sessions  # noqa: E402

BASE = "http://127.0.0.1:8000"


def call(path: str, officer: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body else None, method="POST" if body else "GET",
                                 headers={"Authorization": f"Bearer {sessions.issue(officer)}", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


h = call("/api/health/detail", "RJ-CYB-2690")
m = h["model"]
print("AI mode:", h["ai"], "| provider", m.get("provider", "ollama"), "| version", m.get("version"), "| model", m["model"],
      "installed" if m["installed"] else "NOT installed (run: ollama pull " + m["model"] + ")")
r = call("/api/v5/cases/CR-2026-0301/ask", "RJ-CYB-2231", {"question": "Kya kisi ne phone badla?"})
print("Routed by", (r.get("route") or {}).get("by"), "to", r["intent"], "with", len(r["facts"]), "cited facts")
