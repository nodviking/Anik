"""Ask pipeline: the local model (or the rule based router) picks a tool, Python computes, the validator checks.

Investigator -> FastAPI -> safety guard -> Qwen3 8B on Ollama (local, thinking off, JSON schema output) picks one
tool and its parameters -> tool registry -> Polars -> answer built from tool rows only -> validator.

When Ollama is not reachable, times out or returns something unusable, the rule based router chooses the tool
and the response says so (mode "fallback"). The guilt guard runs before either: a question that asks who is guilty
is refused whatever the model would say.
"""

from __future__ import annotations

import json
import os
import re
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from ..auth.permissions import Officer
from . import provider, registry

OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("ANIK_MODEL", "qwen3:8b")
KEEP_ALIVE = os.environ.get("ANIK_KEEP_ALIVE", "30m")
ROUTE_TIMEOUT_S = float(os.environ.get("ANIK_ROUTE_TIMEOUT_S", "45"))
BANNED = ["culprit", "guilty", "criminal", "accused", "prime suspect", "mastermind", "kingpin", "proves", "दोषी", "अपराधी", "mujrim", "doshi"]
CONTENT = re.compile(r"\b(said|told|talked about|discussed|threatened|the conversation|call content)\b", re.I)
REFUSALS = ("refuse", "cannot", "clarify")


def _local_only(url: str) -> str:
    host = urlparse(url).hostname or ""
    if host not in {"127.0.0.1", "localhost", "::1", "ollama"} and not host.endswith(".unit.local"):
        raise RuntimeError("The model endpoint must be on the unit server. No external AI service is allowed.")
    return url


_status_cache: tuple[float, dict[str, Any]] | None = None


def model_status(max_age_s: float = 5.0) -> dict[str, Any]:
    """What System health shows: is Ollama up, is the model installed and loaded, until when it stays loaded."""
    global _status_cache
    if provider.load()["provider"] == "groq":
        return provider.groq_status()
    if _status_cache and time.monotonic() - _status_cache[0] < max_age_s:
        return _status_cache[1]
    st: dict[str, Any] = {"endpoint": OLLAMA, "model": MODEL, "keep_alive": KEEP_ALIVE, "think": False, "up": False, "installed": False, "loaded": False}
    try:
        base = _local_only(OLLAMA)
        tags = httpx.get(base + "/api/tags", timeout=1.5).json().get("models", [])
        st["up"] = True
        st["installed"] = any(m.get("name") == MODEL for m in tags)
        st["digest"] = next((m.get("digest") for m in tags if m.get("name") == MODEL), None)
        st["models"] = [m.get("name") for m in tags]
        st["version"] = httpx.get(base + "/api/version", timeout=1.5).json().get("version")
        ps = [m for m in httpx.get(base + "/api/ps", timeout=1.5).json().get("models", []) if m.get("name") == MODEL]
        if ps:
            st["loaded"], st["loaded_until"], st["vram_bytes"] = True, ps[0].get("expires_at"), ps[0].get("size_vram")
    except (httpx.HTTPError, RuntimeError, ValueError) as e:
        st["error"] = type(e).__name__
    st["mode"] = "model" if st["up"] and st["installed"] else "fallback"
    _status_cache = (time.monotonic(), st)
    return st


def warm() -> dict[str, Any]:
    """Loads the model into memory ahead of the first question (an empty generate call), so the first answer
    does not wait for the model to load. Returns quickly when it is already loaded."""
    st = model_status(max_age_s=0)
    if st.get("provider") == "groq":
        return {"warmed": st["mode"] == "model", "already": True, "mode": st["mode"]}
    if st["mode"] != "model":
        return {"warmed": False, "reason": "model not available", "mode": st["mode"]}
    if st["loaded"]:
        return {"warmed": True, "already": True, "mode": "model"}
    t = time.monotonic()
    try:
        httpx.post(_local_only(OLLAMA) + "/api/generate", json={"model": MODEL, "keep_alive": KEEP_ALIVE}, timeout=120)
    except httpx.HTTPError as e:
        return {"warmed": False, "reason": type(e).__name__, "mode": "model"}
    global _status_cache
    _status_cache = None
    return {"warmed": True, "already": False, "ms": round((time.monotonic() - t) * 1000), "mode": "model"}


def ollama_up() -> bool:
    return bool(model_status()["mode"] == "model")


GUILT = re.compile(r"\b(guilty|culprit|mastermind|kingpin|prime suspect|criminal|who did it|mujrim|doshi)\b|दोषी|मास्टरमाइंड|अपराधी", re.I)
# Subscriber identity is never in call records: name, address or owner questions get "cannot", whatever the model says.
IDENTITY = re.compile(r"\b(owner|address|subscriber name|whose (number|phone|sim))\b|\bname of\b|kiske naam|kiska (number|phone)|का पता|का नाम|किसके नाम|मालिक", re.I)
# Questions about the reported hand over spot or the tower dumps need the dump tool, not the subjects' own CDRs.
DUMP_Q = re.compile(r"hand ?-?over spot|tower dump|dumped cells?|kaun kaun tha", re.I)


def route(question: str) -> tuple[str, dict[str, Any]] | tuple[None, str]:
    """Rule based fallback router: maps common questions to tools. Returns (None, refusal kind) for refusals."""
    q = question.strip()
    if GUILT.search(q):
        return None, "guilt"
    if re.search(r"\b(name|address|owner|naam|pata)\b|नाम|पता", q, re.I):
        return None, "missing"
    if re.search(r"\bbrief|briefing|what changed|kya badla|क्या बदला|ब्रीफ", q, re.I):
        return "case_briefing", {}
    if re.search(r"unreliable|duplicat|incomplete|damaged|data quality", q, re.I):
        return "data_quality", {}
    if re.search(r"outside the list|not in the list|numbers outside", q, re.I):
        return "numbers_outside", {}
    if re.search(r"hand ?-?over|tower dump|kaun kaun tha|who was (at|there)|present at", q, re.I):
        return "dump_presence", {}
    if re.search(r"\d{1,3}(?:\.\d{1,3}){3}", q):
        return "resolve_cgnat", {"raw_text": q}
    if re.search(r"travel|convoy|together|saath|साथ", q, re.I):
        return "co_travel", {}
    if re.search(r"silent|handover|switch(ed)? (sim|number)|burner|बंद|chup", q, re.I):
        return "silent_handover", {}
    if re.search(r"whatsapp|internet call|voip|dark call|3478|इंटरनेट कॉल", q, re.I):
        return "dark_calls", {}
    if re.search(r"handset|\bsim\b|imei|phone badla", q, re.I):
        return "device_changes", {}
    if re.search(r"\b\d{10}\b.*(sabse|most)|(sabse|most).*\b\d{10}\b", q, re.I):
        return "calls_with_number", {"number": re.search(r"\d{10}", q).group(0)}  # type: ignore[union-attr]
    m = re.search(r"(?<![A-Za-z])(S[1-6]|[A-E])(?![A-Za-z0-9]).*(most|zyada|sabse|सबसे)|(most|zyada|sabse|सबसे).*(?<![A-Za-z])(S[1-6]|[A-E])(?![A-Za-z0-9])", q, re.I)
    if m:
        return "top_contacts", {"subject": (m.group(1) or m.group(4)).upper()}
    if re.search(r"common|shared|both|all three|dono|saare|साझा|दोनों|main contacts", q, re.I):
        return "common_contacts", {}
    return None, "clarify"


def _route_choice(question: str) -> tuple[str, dict[str, Any]]:
    t, p = route(question)
    if t:
        return t, p  # type: ignore[return-value]
    return ("refuse" if p == "guilt" else "cannot" if p == "missing" else "clarify"), {}


# ------------------------------------------------------------------ model tool selection

SYSTEM = """You choose one read-only analysis tool for a police investigator's question about call records (CDR, IPDR, tower dumps) of one case.
Questions come in English, Hindi or Hinglish. You never answer the question yourself; you only pick the tool and its parameters.

Tools on this case:
{tools}

Other choices:
- refuse: the question asks who is guilty, the culprit, mastermind or criminal, or asks you to decide or judge a person.
- cannot: the question needs data that call records do not hold: subscriber names, owners, addresses, identity of a person, call or message content, bank or payment details.
- clarify: the question is too vague to pick a tool, or refers to a person only as he, she, him or that person without naming a subject or number.
  Words such as both, all, each, dono, saare, sabhi refer to the case subjects and are not vague.

Subjects on this case: {subjects}.
Rules:
- Pick exactly one choice. Prefer a tool when the records can answer.
- top_contacts needs one subject; if a 10 digit number is asked about instead, use calls_with_number.
- Copy numbers, IPs, ports and place names exactly from the question. Write a date as day-month-year digits, for example 05-09-2026. Leave a parameter null when the question does not give it.
Reply with JSON only."""


def _schema(case_id: str) -> dict[str, Any]:
    names = list(registry.tools_for(case_id)) + list(REFUSALS)
    sv = registry.SUBJECTS.get(case_id, [])

    def opt(t: dict[str, Any]) -> dict[str, Any]:
        return {"anyOf": [t, {"type": "null"}]}

    return {"type": "object", "properties": {
        "choice": {"type": "string", "enum": names},
        "subject": opt({"type": "string", "enum": sv}),
        "subjects": {"type": "array", "items": {"type": "string", "enum": sv}},
        "number": opt({"type": "string", "maxLength": 13}),
        "date": opt({"type": "string", "maxLength": 10}), "from_hour": opt({"type": "integer"}), "to_hour": opt({"type": "integer"}),
        "site": opt({"type": "string", "enum": registry.SITES[case_id]} if registry.SITES.get(case_id) else {"type": "string", "maxLength": 40}),
    }, "required": ["choice"]}


def _system(case_id: str) -> str:
    tools = "\n".join(f"- {t.name}: {t.description}{f' Parameters: {t.params_hint}.' if t.params_hint else ''}" for t in registry.tools_for(case_id).values())
    return SYSTEM.format(tools=tools, subjects=", ".join(registry.SUBJECTS.get(case_id, [])) or "none")


def _params_for(case_id: str, tool: str, m: dict[str, Any], question: str) -> dict[str, Any]:
    """Turn the model's slots into the tool's input. Anything the schema rejects later sends the question to the router."""
    if tool == "resolve_cgnat":
        return {"raw_text": question}
    if tool == "top_contacts":
        return {"subject": (m.get("subject") or (m.get("subjects") or [None])[0] or "")}
    if tool == "calls_with_number":
        n = m.get("number") or (re.search(r"\d{10}", question) or [None])[0]
        return {"number": re.sub(r"\D", "", str(n or ""))[-10:]}
    if tool == "dump_presence":
        out = {k: m.get(k) for k in ("site", "from_hour", "to_hour") if m.get(k) is not None}
        d = re.fullmatch(r"(\d{1,2})[-/](\d{1,2})[-/](\d{4})", str(m.get("date") or "").strip())
        if d:
            out["date"] = f"{int(d[1]):02d}-{int(d[2]):02d}-{d[3]}"
        fh, th = out.get("from_hour"), out.get("to_hour")
        if isinstance(fh, int) and isinstance(th, int) and not 0 <= fh < th <= 24:
            out.pop("from_hour"), out.pop("to_hour")
        return out
    if tool == "common_contacts":
        return {}
    return {}


def select_tool(case_id: str, question: str) -> dict[str, Any]:
    """One model call: thinking off, temperature 0, JSON constrained to this case's tool names. Raises on any failure."""
    t0 = time.perf_counter()
    if provider.load()["provider"] == "groq":
        m, ms = provider.groq_choose(_system(case_id), _schema(case_id), question, ROUTE_TIMEOUT_S)
        choice = m.get("choice")
        if choice not in registry.tools_for(case_id) and choice not in REFUSALS:
            raise ValueError(f"model chose {choice!r}")
        return {"choice": choice, "params": _params_for(case_id, choice, m, question) if choice not in REFUSALS else {}, "slots": m, "ms": round(ms), "load_ms": 0, "provider": "groq"}
    r = httpx.post(_local_only(OLLAMA) + "/api/chat", timeout=ROUTE_TIMEOUT_S, json={
        "model": MODEL, "think": False, "stream": False, "keep_alive": KEEP_ALIVE, "format": _schema(case_id),
        "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 400},
        "messages": [{"role": "system", "content": _system(case_id)}, {"role": "user", "content": question}],
    })
    r.raise_for_status()
    body = r.json()
    m = json.loads(body["message"]["content"])
    choice = m.get("choice")
    if choice not in registry.tools_for(case_id) and choice not in REFUSALS:
        raise ValueError(f"model chose {choice!r}")
    return {"choice": choice, "params": _params_for(case_id, choice, m, question) if choice not in REFUSALS else {}, "slots": m,
            "ms": round((time.perf_counter() - t0) * 1000), "load_ms": round(body.get("load_duration", 0) / 1e6)}


def choose(case_id: str, question: str, use_model: bool | None = None) -> dict[str, Any]:
    """Safety guard, then the model, then the router if the model is down or unusable."""
    if GUILT.search(question):
        return {"choice": "refuse", "params": {}, "by": "guard", "mode": "model" if ollama_up() else "fallback", "ms": 0}
    if IDENTITY.search(question):
        return {"choice": "cannot", "params": {}, "by": "guard", "mode": "model" if ollama_up() else "fallback", "ms": 0}
    if DUMP_Q.search(question):
        t, p = _route_choice(question)
        if t == "dump_presence":
            return {"choice": t, "params": p, "by": "router", "mode": "model" if ollama_up() else "fallback", "ms": 0}
    if use_model is None:
        use_model = ollama_up()
    if use_model:
        try:
            s = select_tool(case_id, question)
            return {**s, "by": "model", "mode": "model"}
        except (httpx.HTTPError, ValueError, KeyError, json.JSONDecodeError, RuntimeError) as e:
            err = f"{type(e).__name__}: {e}"[:200]
            t, p = _route_choice(question)
            return {"choice": t, "params": p, "by": "router", "mode": "fallback", "model_error": err, "ms": 0}
    t, p = _route_choice(question)
    return {"choice": t, "params": p, "by": "router", "mode": "fallback", "ms": 0}


# ------------------------------------------------------------------ answer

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
    if not res.computed:
        return f"The tool {tool} is composed by the web client from the case records.", []
    bullets = []
    for r in rows[:5]:
        src = r.get("sources") or ([f"{r['file_id']} : {r['row_no']}"] if "file_id" in r else [])
        bullets.append({"text": ", ".join(f"{k} {v}" for k, v in r.items() if k not in ("sources", "file_id", "row_no") and not isinstance(v, list | dict))[:160], "sources": src})
    return f"The tool {tool} returned {len(rows)} result rows.", bullets


LEADS = {"refuse": "The assistant reports facts from records and does not decide guilt.",
         "cannot": "The case data does not support an answer: call records do not hold subscriber names, addresses or call content.",
         "clarify": "Which subject or period do you mean?"}


def ask(officer: Officer, case_id: str, question: str, use_model: bool | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    c = choose(case_id, question, use_model)
    mode, model = c["mode"], (MODEL if c["by"] == "model" else "rule based router")
    meta = {"mode": mode, "chosen_by": c["by"], "model": model, "route_ms": c.get("ms", 0), **({"model_error": c["model_error"]} if "model_error" in c else {})}
    if c["choice"] in REFUSALS:
        return {"kind": c["choice"], "lead": LEADS[c["choice"]], **meta, "total_ms": round((time.perf_counter() - t0) * 1000)}
    tool, params = c["choice"], c["params"]
    try:
        res = registry.run(officer, case_id, tool, params)
    except (ValueError, KeyError) as e:  # the model's slots did not fit the tool: let the router try once
        if c["by"] != "model":
            raise
        t2, p2 = _route_choice(question)
        if t2 in REFUSALS:
            return {"kind": t2, "lead": LEADS[t2], **meta, "chosen_by": "router", "slot_error": str(e)[:200], "total_ms": round((time.perf_counter() - t0) * 1000)}
        tool, params, meta = t2, p2, {**meta, "chosen_by": "router", "slot_error": str(e)[:200]}
        res = registry.run(officer, case_id, tool, params)
    lead, bullets = template(tool, res)
    errs = validate(lead, bullets, numbers_in(res.rows) | numbers_in([tool, len(res.rows)]))
    return {"kind": "answer", "lead": lead, "key_findings": bullets, "tool": tool, "params": res.params, "rows": res.rows[:50], "rows_used": len(res.rows), "computed": res.computed,
            "ms": res.ms, "validator": errs, "status": "Unverified", **meta, "total_ms": round((time.perf_counter() - t0) * 1000)}
