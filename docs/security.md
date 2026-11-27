# Security

- **Mutual TLS.** Unit CA (`ops/pki`), Caddy with TLS 1.3 and `client_auth require_and_verify` plus CRL (`ops/proxy/Caddyfile`). Forged device headers are stripped; FastAPI trusts the verified fingerprint only from the proxy address. Test: `backend/tests/test_mtls.py` (no certificate refused, revoked refused, valid accepted, device in audit).
- **Devices.** Settings > Unit > Devices issues and revokes station certificates. A revoked computer cannot sign in.
- **Roles and membership.** One permission table (`backend/app/auth/permissions.py`), tested by calling every endpoint as every role. PostgreSQL row level security repeats the membership rule (`ops/postgres/rls.sql`). Break glass: a supervisor grants 24 hours with a reason; it expires and is audited.
- **Database.** `hostssl` with `clientcert=verify-full` only.
- **Audit.** `h_n = SHA-256(h_(n-1) || event_n)`, verified on demand and by the nightly job; a break shows in Audit verification.
- **No egress.** All services sit on an internal network; `scripts/no_egress_check.py` fails on any outbound URL or connection attempt. Model endpoints must be on the unit server.
- **Sessions.** Second factor on every session, idle lock after 15 minutes, Ctrl L locks. CSP without inline scripts or external origins is set at the proxy.
- **Exports.** Need an exporting role and membership; bystander numbers masked by default; every export audited with its hash.
- **Secrets.** Only from env files outside the repository (`ops/env`, git ignored).
