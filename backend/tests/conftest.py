"""Every test session writes its automation state to a temporary folder, and the background worker stays off
(tests drive the runner themselves)."""

import os
import tempfile

os.environ.setdefault("ANIK_STATE_DIR", tempfile.mkdtemp(prefix="anik-state-"))
os.environ["ANIK_AUTOMATION"] = "0"
os.environ.setdefault("ANIK_LEGACY_DEMO", "1")  # most tests exercise the old demo case; v5 tests make their own cases
os.environ.setdefault("ANIK_DEMO_SEED", "0")
os.environ.setdefault("ANIK_ROUTER", "rules")  # v5 Ask routes by rules in tests: no model call, same answer every run
# Never read the officer's real model choice (~/.anik/ai-settings.json): tests start on the default, local Ollama.
os.environ["ANIK_SETTINGS_FILE"] = os.path.join(tempfile.mkdtemp(prefix="anik-ai-"), "ai-settings.json")


import pytest  # noqa: E402


@pytest.fixture
def fresh_state(tmp_path, monkeypatch):
    """An empty state database and intake root for one test."""
    from app import auditlog, state

    monkeypatch.setenv("ANIK_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("ANIK_INTAKE_DIR", str(tmp_path / "intake"))
    state.reset_for_tests()
    auditlog._loaded_from = None
    from app.jobs import runner

    monkeypatch.setattr(runner, "BACKOFF_S", 0.0)
    yield tmp_path
    state.reset_for_tests()
    auditlog._loaded_from = None
