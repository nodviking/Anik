"""Ask pipeline: router or local model picks a tool, Python computes, the model explains, the validator checks.

Investigator -> FastAPI -> Qwen3 8B (Ollama, local) -> tool registry -> Polars and DuckDB -> verified results
-> model explains -> validator -> answer. When Ollama is not reachable the rule based router chooses the tool and a
template writes the answer; the response says so.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any
from urllib.parse import urlparse

import httpx

from ..auth.permissions import Officer
from . import registry

OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("TRINETRA_MODEL", "qwen3:8b")
BANNED = ["culprit", "guilty", "criminal", "accused", "prime suspect", "mastermind", "kingpin", "proves", "दोषी", "अपराधी", "mujrim", "doshi"]
CONTENT = re.compile(r"\b(said|told|talked about|discussed|threatened|the conversation|call content)\b", re.I)


def _local_only(url: str) -> str:
    host = urlparse(url).hostname or ""
    if host not in {"127.0.0.1", "localhost", "::1", "ollama"} and not host.endswith(".unit.local"):
        raise RuntimeError("The model endpoint must be on the unit server. No external AI service is allowed.")
    return url


def ollama_up() -> bool:
    try:
        return httpx.get(_local_only(OLLAMA) + "/api/tags", timeout=1.5).status_code == 200
    except (httpx.HTTPError, RuntimeError):
        return False


GUILT = re.compile(r"\b(guilty|culprit|mastermind|kingpin|prime suspect|criminal|who did it|mujrim|doshi)\b|दोषी|मास्टरमाइंड|अपराधी", re.I)


def route(question: str) -> tuple[str, dict[str, Any]] | tuple[None, str]:
    """Rule based fallback router: maps common questions to tools. Returns (None, refusal kind) for refusals."""
    q = question.strip()
    if GUILT.search(q):
        return None, "guilt"
    if re.search(r"\b(name|address|owner|naam|pata)\b|नाम|पता", q, re.I):
        return None, "missing"
    if re.search(r"\d{1,3}(?:\.\d{1,3}){3}", q):
        return "resolve_cgnat", {"raw_text": q}
    if re.search(r"travel|convoy|together|saath|साथ", q, re.I):
        return "co_travel", {}
    if re.search(r"silent|handover|switch(ed)? (sim|number)|burner|बंद|chup", q, re.I):
        return "silent_handover", {}
    if re.search(r"whatsapp|internet call|voip|dark call|3478|इंटरनेट कॉल", q, re.I):
        return "dark_calls", {}
    m = re.search(r"(?<![A-Za-z])([A-E])(?![A-Za-z]).*(most|zyada|sabse|सबसे)|(most|zyada|sabse|सबसे).*(?<![A-Za-z])([A-E])(?![A-Za-z])", q, re.I)
    if m:
        return "top_contacts", {"subject": (m.group(1) or m.group(4)).upper()}
    if re.search(r"common|shared|both|all three|dono|saare|साझा|दोनों", q, re.I):
        return "common_contacts", {}
    return None, "clarify"


def numbers_in(obj: Any) -> set[str]:
    s = json.dumps(obj, default=str)
    return {x.replace(",", "") for x in re.findall(r"\d[\d,]*", s)}


def validate(text: str, bullets: list[dict[str, Any]], allowed_numbers: set[str]) -> list[str]:
    errs: list[str] = []
    for n in re.findall(r"\d[\d,]*", text):
        if n.replace(",", "") not in allowed_numbers:
            errs.append(f"Number {n} is not in the tool output.")
    for b in bullets:
        if not b.get("sources"):
            errs.append("A key finding has no source.")
    low = (text + " " + " ".join(str(b.get("text", "")) for b in bullets)).lower()
    errs += [f'Banned word "{w}".' for w in BANNED if w in low]
    if CONTENT.search(text):
        errs.append("Claim about the content of calls.")
    return errs


def template(tool: str, res: registry.ToolResult) -> tuple[str, list[dict[str, Any]]]:
    rows = res.rows
    if tool == "resolve_cgnat" and rows and rows[0].get("status") == "one":
        r = rows[0]
        return f"The login matches one session of subject {r.get('subject')} {r['source']}.", [{"text": f"Session at {r['ist']} IST", "sources": [r["source"]]}]
    bullets = []
    for r in rows[:5]:
        src = r.get("sources") or ([f"{r['file_id']} : {r['row_no']}"] if "file_id" in r else [])
        bullets.append({"text": ", ".join(f"{k} {v}" for k, v in r.items() if k not in ("sources", "file_id", "row_no") and not isinstance(v, list | dict))[:160], "sources": src})
    return f"The tool {tool} returned {len(rows)} result rows.", bullets


def ask(officer: Officer, case_id: str, question: str) -> dict[str, Any]:
    picked = route(question)
    mode = "model" if ollama_up() else "fallback"
    if picked[0] is None:
        kind = picked[1]
        lead = {"guilt": "The assistant reports facts from records and does not decide guilt.", "missing": "The case data does not support an answer: it does not hold subscriber names or addresses.", "clarify": "Which subject or period do you mean?"}[str(kind)]
        return {"kind": "refuse" if kind == "guilt" else "cannot" if kind == "missing" else "clarify", "lead": lead, "mode": mode}
    tool, params = picked
    res = registry.run(officer, case_id, tool, params)
    lead, bullets = template(tool, res)
    if mode == "model":
        try:
            prompt = f"Explain this tool result in one or two plain sentences for a police officer. Use only numbers present in the result. Never judge guilt.\nTool: {tool}\nResult: {json.dumps(res.rows[:20], default=str)[:6000]}"
            r = httpx.post(_local_only(OLLAMA) + "/api/generate", json={"model": MODEL, "prompt": prompt, "stream": False, "options": {"temperature": 0.2, "num_ctx": 16384}, "keep_alive": "30m"}, timeout=60)
            text = r.json().get("response", "").strip()
            allowed_n = numbers_in(res.rows)
            errs = validate(text, bullets, allowed_n)
            if errs:  # one retry with the validator message
                r = httpx.post(_local_only(OLLAMA) + "/api/generate", json={"model": MODEL, "prompt": prompt + "\nFix: " + "; ".join(errs), "stream": False, "options": {"temperature": 0.1}}, timeout=60)
                text = r.json().get("response", "").strip()
                errs = validate(text, bullets, allowed_n)
            if not errs and text:
                lead = text
        except httpx.HTTPError:
            mode = "fallback"
    return {"kind": "answer", "lead": lead, "key_findings": bullets, "tool": tool, "params": res.params, "rows_used": len(res.rows), "ms": res.ms, "mode": mode,
            "status": "Unverified", "model": MODEL if mode == "model" else "rule based router"}
