"""Every test session writes its state to a temporary folder; the nightly upkeep and the demo seed stay off."""

import os
import tempfile

os.environ.setdefault("ANIK_STATE_DIR", tempfile.mkdtemp(prefix="anik-state-"))
os.environ["ANIK_AUTOMATION"] = "0"
os.environ.setdefault("ANIK_DEMO_SEED", "0")
os.environ.setdefault("ANIK_ROUTER", "rules")  # v5 Ask routes by rules in tests: no model call, same answer every run
# Never read the officer's real model choice (~/.anik/ai-settings.json): tests start on the default, local Ollama.
os.environ["ANIK_SETTINGS_FILE"] = os.path.join(tempfile.mkdtemp(prefix="anik-ai-"), "ai-settings.json")


import pytest  # noqa: E402


@pytest.fixture
def fresh_state(tmp_path, monkeypatch):
    """An empty state database for one test."""
    from app import auditlog, state

    monkeypatch.setenv("ANIK_STATE_DIR", str(tmp_path / "state"))
    state.reset_for_tests()
    auditlog._loaded_from = None
    yield tmp_path
    state.reset_for_tests()
    auditlog._loaded_from = None


@pytest.fixture(scope="session")
def demo_case() -> str:
    """The synthetic demo case at a small scale, seeded once per test session in the session state folder."""
    from app.ingest import demo
    demo.seed(scale=0.03)
    return demo.CASE
