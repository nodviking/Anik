"""Every test session writes its automation state to a temporary folder, and the background worker stays off
(tests drive the runner themselves)."""

import os
import tempfile

os.environ.setdefault("ANIK_STATE_DIR", tempfile.mkdtemp(prefix="anik-state-"))
os.environ["ANIK_AUTOMATION"] = "0"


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
