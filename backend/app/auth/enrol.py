"""Administrator tool: print an officer's authenticator enrolment link (otpauth URI) to type or scan into the
officer's authenticator app at the unit, in person. Run on the unit server only:
    .venv/bin/python -m app.auth.enrol RJ-CYB-2231 [--reset]"""

from __future__ import annotations

import base64
import secrets
import sys

from .. import state
from ..auditlog import audit
from . import sessions


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    oid = argv[0].upper()
    sessions.ensure_accounts()
    if not state.one("SELECT 1 FROM accounts WHERE officer = ?", (oid,)):
        print(f"No account {oid}.")
        return 1
    if "--reset" in argv:
        state.execute("UPDATE accounts SET totp_secret = ? WHERE officer = ?", (base64.b32encode(secrets.token_bytes(20)).decode(), oid))
    sec = state.one("SELECT totp_secret FROM accounts WHERE officer = ?", (oid,))["totp_secret"]  # type: ignore[index]
    audit("administrator console", "auth.enrolment.shown", None, account=oid, reset="--reset" in argv)
    print(f"otpauth://totp/ANIK:{oid}?secret={sec}&issuer=ANIK&digits=6&period=30")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
