"""Sign-in on the unit server and signed, expiring sessions.

Passwords are stored as argon2id hashes and second factors as per-officer TOTP secrets (RFC 6238), both only in the
state database. A session is a row in the state database plus a token: base64url(payload) "." base64url(HMAC-SHA256),
with the secret kept in a file readable only by the unit server's user. The officer and roles come from the verified
session, never from a request header. A session is first "password" (5 minutes, second factor only), then "full" (8
hours). Logout and lockout revoke it on the server.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import struct
import time
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from .. import state
from .officers import DEV_OFFICERS

state.add_schema("""
CREATE TABLE IF NOT EXISTS accounts (officer TEXT PRIMARY KEY, pw_hash TEXT NOT NULL, totp_secret TEXT NOT NULL, failed TEXT NOT NULL DEFAULT '[]', locked_until REAL,
  mfa_fails INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, officer TEXT NOT NULL, stage TEXT NOT NULL, created REAL NOT NULL, expires REAL NOT NULL,
  revoked REAL, device TEXT);
""")

COOKIE = "anik_session"
PENDING_S = 300
FULL_S = 8 * 3600
_ph = PasswordHasher()


def training_password() -> str:
    return os.environ.get("ANIK_TRAINING_PASSWORD", "Anik@2026")


def training_mode() -> bool:
    return os.environ.get("ANIK_TRAINING_MODE", "0") == "1"


def _secret() -> bytes:
    env = os.environ.get("ANIK_SESSION_SECRET")
    if env:
        return env.encode()
    p = state.state_dir() / "session.key"
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as fh:
            fh.write(secrets.token_bytes(32))
    return p.read_bytes()


def ensure_accounts() -> None:
    """Training accounts: every officer gets the training password (from ANIK_TRAINING_PASSWORD, set outside the
    repository in deployment) as an argon2id hash and a random TOTP secret. Existing accounts are never reset."""
    have = {r["officer"] for r in state.query("SELECT officer FROM accounts")}
    pw = training_password()
    for oid in DEV_OFFICERS:
        if oid not in have:
            state.execute("INSERT INTO accounts (officer, pw_hash, totp_secret) VALUES (?,?,?)", (oid, _ph.hash(pw), base64.b32encode(secrets.token_bytes(20)).decode()))


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _sign(payload: dict[str, Any]) -> str:
    body = _b64(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    return body + "." + _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())


def issue(officer: str, stage: str = "full", ttl_s: float = FULL_S, device: str | None = None) -> str:
    sid = secrets.token_urlsafe(18)
    now = time.time()
    state.execute("INSERT INTO sessions (sid, officer, stage, created, expires, device) VALUES (?,?,?,?,?,?)", (sid, officer, stage, now, now + ttl_s, device))
    return _sign({"sid": sid, "sub": officer, "stage": stage, "exp": int(now + ttl_s)})


def verify(token: str | None, stage: str = "full") -> dict[str, Any] | None:
    """The session row for a valid token of the given stage, or None: bad signature, expired, revoked or wrong stage."""
    if not token or token.count(".") != 1:
        return None
    body, sig = token.split(".")
    try:
        good = hmac.compare_digest(_unb64(sig), hmac.new(_secret(), body.encode(), hashlib.sha256).digest())
        p = json.loads(_unb64(body)) if good else None
    except (ValueError, TypeError):
        return None
    if not p or p.get("stage") != stage or p.get("exp", 0) < time.time():
        return None
    row = state.one("SELECT * FROM sessions WHERE sid = ? AND officer = ? AND stage = ?", (p["sid"], p["sub"], stage))
    if not row or row["revoked"] or row["expires"] < time.time() or row["officer"] not in DEV_OFFICERS:
        return None
    return row


def revoke(token: str | None) -> None:
    for st in ("full", "password"):
        row = verify(token, st)
        if row:
            state.execute("UPDATE sessions SET revoked = ? WHERE sid = ?", (time.time(), row["sid"]))


def check_password(officer: str, password: str) -> str:
    """'ok', 'locked' or 'bad'. Five wrong passwords in 15 minutes lock the account for 15 minutes."""
    ensure_accounts()
    a = state.one("SELECT * FROM accounts WHERE officer = ?", (officer,))
    now = time.time()
    if not a:
        _ph.hash(password)  # same work either way, so the answer time does not reveal which IDs exist
        return "bad"
    if a["locked_until"] and a["locked_until"] > now:
        return "locked"
    try:
        _ph.verify(a["pw_hash"], password)
    except VerificationError:
        failed = [t for t in json.loads(a["failed"]) if now - t < 900] + [now]
        locked = now + 900 if len(failed) >= 5 else None
        state.execute("UPDATE accounts SET failed = ?, locked_until = ? WHERE officer = ?", (json.dumps([] if locked else failed), locked, officer))
        return "locked" if locked else "bad"
    state.execute("UPDATE accounts SET failed = '[]', locked_until = NULL WHERE officer = ?", (officer,))
    return "ok"


def _totp(secret_b32: str, counter: int) -> str:
    key = base64.b32decode(secret_b32)
    d = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = d[19] & 0xF
    return f"{(struct.unpack('>I', d[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def totp_now(officer: str) -> str:
    ensure_accounts()
    a = state.one("SELECT totp_secret FROM accounts WHERE officer = ?", (officer,))
    return _totp(a["totp_secret"], int(time.time() // 30)) if a else ""


def check_code(officer: str, code: str) -> str:
    """'ok', 'bad' or 'restart' (five wrong codes end the pending session)."""
    a = state.one("SELECT totp_secret, mfa_fails FROM accounts WHERE officer = ?", (officer,))
    if not a:
        return "bad"
    step = int(time.time() // 30)
    c = "".join(ch for ch in code if ch.isdigit())
    if any(hmac.compare_digest(c, _totp(a["totp_secret"], step + d)) for d in (-1, 0, 1)):
        state.execute("UPDATE accounts SET mfa_fails = 0 WHERE officer = ?", (officer,))
        return "ok"
    fails = a["mfa_fails"] + 1
    state.execute("UPDATE accounts SET mfa_fails = ? WHERE officer = ?", (0 if fails >= 5 else fails, officer))
    return "restart" if fails >= 5 else "bad"


def change_password(officer: str, current: str, new: str) -> None:
    """Needs the current password; the new one at least 12 characters with a letter and a digit, not the same."""
    if check_password(officer, current) != "ok":
        raise ValueError("The current password is not correct.")
    if len(new) < 12 or new == current or not any(ch.isdigit() for ch in new) or not any(ch.isalpha() for ch in new):
        raise ValueError("Use at least 12 characters with letters and digits, different from the current password.")
    state.execute("UPDATE accounts SET pw_hash = ? WHERE officer = ?", (_ph.hash(new), officer))


def set_temporary_password(officer: str) -> str:
    """A new random password (shown once to the administrator); every open session of the officer ends."""
    ensure_accounts()
    pw = "Temp-" + secrets.token_urlsafe(9)
    state.execute("UPDATE accounts SET pw_hash = ?, failed = '[]', locked_until = NULL WHERE officer = ?", (_ph.hash(pw), officer))
    state.execute("UPDATE sessions SET revoked = ? WHERE officer = ? AND revoked IS NULL", (time.time(), officer))
    return pw
