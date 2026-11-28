"""Every test session writes its automation state to a temporary folder, and the background worker stays off
(tests drive the runner themselves)."""

import os
import tempfile

os.environ.setdefault("ANIK_STATE_DIR", tempfile.mkdtemp(prefix="anik-state-"))
os.environ["ANIK_AUTOMATION"] = "0"
