"""Which model chooses the tool for Ask: the local Ollama model (default) or gpt-oss-120b on Groq (opt in).

With Groq, the officer's question and the list of tool names leave this machine for api.groq.com; case records never
do, because the model only picks a tool and the answer is composed from the records on this machine. The API key is
kept in a settings file readable only by this user and is never sent back to the page (only its last four characters).
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

import httpx

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "openai/gpt-oss-120b"
SETTINGS = Path(os.environ.get("ANIK_SETTINGS_FILE") or Path.home() / ".anik" / "ai-settings.json")
_cache: dict[str, Any] | None = None


def load() -> dict[str, Any]:
    global _cache
    if _cache is None:
        try:
            _cache = json.loads(SETTINGS.read_text())
        except (OSError, ValueError):
            _cache = {}
    return {"provider": _cache.get("provider", "ollama"), "groq_key": _cache.get("groq_key", "")}


def save(provider: str, groq_key: str | None = None) -> dict[str, Any]:
    """Stores the choice; an empty key keeps the stored one. The file is created readable by this user only."""
    global _cache
    if provider not in ("ollama", "groq"):
        raise ValueError("Provider must be ollama or groq.")
    cur = load()
    key = groq_key.strip() if groq_key else cur["groq_key"]
    if provider == "groq" and not key:
        raise ValueError("Add a Groq API key to use Groq.")
    SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS.touch(mode=0o600, exist_ok=True)
    os.chmod(SETTINGS, 0o600)
    SETTINGS.write_text(json.dumps({"provider": provider, "groq_key": key}))
    _cache = {"provider": provider, "groq_key": key}
    return public()


def public() -> dict[str, Any]:
    """What the page may see: the choice, the model, whether a key is stored and its last four characters."""
    s = load()
    k = s["groq_key"]
    return {"provider": s["provider"], "groq_model": GROQ_MODEL, "key_set": bool(k), "key_hint": f"…{k[-4:]}" if k else "", "external": s["provider"] == "groq"}


def groq_status() -> dict[str, Any]:
    s = load()
    up = bool(s["groq_key"])
    return {"provider": "groq", "endpoint": "https://api.groq.com", "model": GROQ_MODEL, "keep_alive": "", "think": False, "up": up, "installed": up, "loaded": up,
            "version": "Groq cloud", "mode": "model" if up else "fallback", "external": True}


def groq_choose(system: str, schema: dict[str, Any], question: str, timeout_s: float) -> tuple[dict[str, Any], float]:
    """One call to gpt-oss-120b on Groq: temperature 0, output constrained to the same JSON schema as the local model."""
    key = load()["groq_key"]
    if not key:
        raise RuntimeError("No Groq API key stored.")
    t0 = time.perf_counter()
    body: dict[str, Any] = {"model": GROQ_MODEL, "temperature": 0, "max_completion_tokens": 600,
                            "messages": [{"role": "system", "content": system}, {"role": "user", "content": question}],
                            "response_format": {"type": "json_schema", "json_schema": {"name": "tool_choice", "schema": schema}}}
    r = httpx.post(GROQ_URL, headers={"Authorization": f"Bearer {key}"}, json=body, timeout=timeout_s)
    if r.status_code == 429:  # rate limited: wait as asked (at most 5 s) and try once more; then the rules route
        try:
            wait = min(5.0, float(r.headers.get("retry-after") or 2))
        except ValueError:
            wait = 2.0
        time.sleep(wait)
        r = httpx.post(GROQ_URL, headers={"Authorization": f"Bearer {key}"}, json=body, timeout=timeout_s)
    if r.status_code == 400:  # older deployments: plain JSON mode with the schema in the prompt
        body["response_format"] = {"type": "json_object"}
        body["messages"][0]["content"] = system + "\nAnswer with one JSON object matching this schema: " + json.dumps(schema)
        r = httpx.post(GROQ_URL, headers={"Authorization": f"Bearer {key}"}, json=body, timeout=timeout_s)
    r.raise_for_status()
    content = r.json()["choices"][0]["message"]["content"]
    return json.loads(content), (time.perf_counter() - t0) * 1000


def groq_test() -> dict[str, Any]:
    """A tiny call to check the key and the model."""
    try:
        m, ms = groq_choose("Reply with JSON.", {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}, "Say ok.", 30)
        return {"ok": bool(m.get("ok", True)), "ms": round(ms), "detail": f"{GROQ_MODEL} answered on Groq in {round(ms)} ms."}
    except (httpx.HTTPError, ValueError, KeyError, RuntimeError) as e:
        msg = str(e)
        if "401" in msg:
            msg = "Groq refused the API key (401)."
        return {"ok": False, "detail": msg[:200]}
