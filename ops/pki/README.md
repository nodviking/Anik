# Unit PKI

- Production: an offline unit CA run with `step-ca`. It issues the server certificates (proxy, PostgreSQL, MinIO, Ollama host) and one client certificate per registered station computer, and publishes a certificate revocation list that the proxy checks on every connection.
  - `step ca init --name "TRINETRA Unit CA" --deployment-type standalone`
  - `step ca certificate STN-JPR-DESK-04 desk04.crt desk04.key --not-after 8760h`
  - `step ca revoke --cert desk04.crt --key desk04.key` then publish the new CRL to the proxy host.
- Development and tests: `make certs` runs `make-dev-certs.sh`, a throwaway CA for localhost with one valid and one revoked station certificate. The backend test `tests/test_mtls.py` exercises the full chain.
- Internal traffic (API to PostgreSQL, MinIO and Ollama) uses certificates from the same CA. PostgreSQL accepts only `hostssl` with `clientcert=verify-full` (see `ops/postgres/pg_hba.conf`).
