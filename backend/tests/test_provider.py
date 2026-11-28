"""The Ask model switch: local Ollama by default, Groq only with a key, and the key never returned."""

import os
import stat

from fastapi.testclient import TestClient

from app.ai import provider
from app.main import SESSION_TOKEN, app

H = {"X-Officer-Id": "RJ-CYB-2231", "X-Anik-Token": SESSION_TOKEN}


def test_switch_between_ollama_and_groq(tmp_path, monkeypatch):
    f = tmp_path / "ai-settings.json"
    monkeypatch.setattr(provider, "SETTINGS", f)
    monkeypatch.setattr(provider, "_cache", None)
    c = TestClient(app)

    assert c.get("/api/ai/provider", headers=H).json()["provider"] == "ollama"
    assert c.post("/api/ai/provider", json={"provider": "groq"}, headers=H).status_code == 422
    assert c.post("/api/ai/provider", json={"provider": "openai"}, headers=H).status_code == 422

    r = c.post("/api/ai/provider", json={"provider": "groq", "api_key": "gsk_secret_value_9876"}, headers=H).json()
    assert r == {**r, "provider": "groq", "key_set": True, "key_hint": "…9876", "external": True}
    assert "gsk_secret_value_9876" not in str(r)
    assert stat.S_IMODE(os.stat(f).st_mode) == 0o600
    assert c.get("/api/health", headers=H).json()["model"]["provider"] == "groq"

    r = c.post("/api/ai/provider", json={"provider": "ollama"}, headers=H).json()
    assert r["provider"] == "ollama" and r["key_set"]  # the key stays stored for switching back
    assert c.post("/api/ai/provider", json={"provider": "groq"}, headers=H).json()["provider"] == "groq"
    c.post("/api/ai/provider", json={"provider": "ollama"}, headers=H)
