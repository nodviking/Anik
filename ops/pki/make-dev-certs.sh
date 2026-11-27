#!/bin/sh
# Throwaway unit CA for development and tests: server certificate, two station client certificates, one revoked, and a CRL.
# Production uses step-ca on the offline unit CA host (see ops/pki/README.md). Output: ops/pki/out (git ignored).
set -eu
OUT="${1:-$(dirname "$0")/out}"
mkdir -p "$OUT" && cd "$OUT"
rm -rf db && mkdir -p db && : > db/index.txt && echo 1000 > db/serial && echo 1000 > db/crlnumber
cat > ca.cnf <<CNF
[ ca ]
default_ca = unitca
[ unitca ]
dir = .
database = db/index.txt
serial = db/serial
crlnumber = db/crlnumber
new_certs_dir = .
default_md = sha256
default_days = 30
default_crl_days = 7
policy = any
copy_extensions = copy
[ any ]
commonName = supplied
[ req ]
distinguished_name = dn
[ dn ]
[ server_ext ]
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1
[ client_ext ]
basicConstraints = CA:FALSE
keyUsage = digitalSignature
extendedKeyUsage = clientAuth
CNF
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout ca.key -out ca.crt -days 30 -subj "/CN=TRINETRA Unit CA (dev)" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
issue() { # name, ext
  openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$1.key" -out "$1.csr" -subj "/CN=$1" 2>/dev/null
  openssl ca -batch -config ca.cnf -cert ca.crt -keyfile ca.key -in "$1.csr" -out "$1.crt" -extensions "$2" -notext 2>/dev/null
}
issue localhost server_ext
issue STN-JPR-DESK-04 client_ext
issue STN-JPR-DESK-09 client_ext
openssl ca -batch -config ca.cnf -cert ca.crt -keyfile ca.key -revoke STN-JPR-DESK-09.crt 2>/dev/null
openssl ca -batch -config ca.cnf -cert ca.crt -keyfile ca.key -gencrl -out ca.crl 2>/dev/null
echo "dev PKI ready in $OUT"
