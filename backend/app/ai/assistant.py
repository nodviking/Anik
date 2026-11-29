"""The local model's status and warm-up, and the guards every Ask passes first (guilt, identity, call content).
The v5 router (app/ingest/assist.py) uses the model chosen in Preferences to pick an analysis; it never writes a fact.

Investigator -> FastAPI -> safety guard -> Qwen3 8B on Ollama (local, thinking off, JSON schema output) picks one
tool and its parameters -> tool registry -> Polars -> answer built from tool rows only -> validator.

When Ollama is not reachable, times out or returns something unusable, the rule based router chooses the tool
and the response says so (mode "fallback"). The guilt guard runs before either: a question that asks who is guilty
is refused whatever the model would say.
"""

from __future__ import annotations

import os
import re
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from . import provider

OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("ANIK_MODEL", "qwen3:8b")
KEEP_ALIVE = os.environ.get("ANIK_KEEP_ALIVE", "30m")
ROUTE_TIMEOUT_S = float(os.environ.get("ANIK_ROUTE_TIMEOUT_S", "45"))
BANNED = ["culprit", "guilty", "criminal", "accused", "prime suspect", "mastermind", "kingpin", "proves", "दोषी", "अपराधी", "mujrim", "doshi"]
CONTENT = re.compile(r"\b(said|say|says|spoke|told|talked about|discussed|threatened|the conversation|call content)\b|kya kaha|क्या कहा|क्या बात हुई", re.I)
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
# Subscriber identity is never in call records: postal/owner questions get "cannot", while technical network/IP addresses stay allowed.
IDENTITY = re.compile(r"\b(owner|subscriber name|whose (number|phone|sim))\b|(?<!ip )(?<!ip-)(?<!mac )(?<!ipv4 )(?<!ipv6 )(?<!public )(?<!private )(?<!dest )(?<!source )(?<!destination )\baddress\b|\bname of\b|kiske naam|kiska (number|phone)|का पता|का नाम|किसके नाम|मालिक", re.I)
# Questions about the reported hand over spot or the tower dumps need the dump tool, not the subjects' own CDRs.
DUMP_Q = re.compile(r"hand ?-?over spot|tower dump|dumped cells?|kaun kaun tha", re.I)


