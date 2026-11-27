"""Entry point of the frozen unit server that the TRINETRA desktop app starts as a sidecar.

The shell passes TRINETRA_PORT (a free loopback port chosen at launch) and TRINETRA_SESSION_TOKEN (256 bits, new
per launch). The server binds to 127.0.0.1 only. Data that ships with the app sits next to the executable.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path


def main() -> None:
    here = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    os.environ.setdefault("TRINETRA_PS03_DIR", str(here / "data" / "ps03"))
    os.environ.setdefault("TRINETRA_FIXTURE_DIR", str(here / "data" / "fixture"))
    os.environ.setdefault("TRINETRA_EVAL_FILE", str(here / "data" / "ai_eval" / "latest.json"))
    port = int(os.environ.get("TRINETRA_PORT", "8000"))
    import uvicorn

    from app.main import app

    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
