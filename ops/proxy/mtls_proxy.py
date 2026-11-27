"""Development stand-in for Caddy: TLS 1.3 only, client certificate required and checked against the unit CA and its CRL.

It forwards each request to the API and replaces any X-Client-Cert-* headers with the verified certificate's
fingerprint and subject. Production uses ops/proxy/Caddyfile with the same rules.
"""

from __future__ import annotations

import asyncio
import hashlib
import ssl
import sys


def context(ca: str, cert: str, key: str, crl: str) -> ssl.SSLContext:
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_3
    ctx.load_cert_chain(cert, key)
    ctx.load_verify_locations(ca)
    ctx.load_verify_locations(crl)
    ctx.verify_flags |= ssl.VERIFY_CRL_CHECK_LEAF
    ctx.verify_mode = ssl.CERT_REQUIRED
    return ctx


async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, upstream: tuple[str, int]) -> None:
    sslobj = writer.get_extra_info("ssl_object")
    der = sslobj.getpeercert(binary_form=True) if sslobj else None
    peer = sslobj.getpeercert() if sslobj else None
    if not der or not peer:
        writer.close()
        return
    fp = "SHA256:" + hashlib.sha256(der).hexdigest()
    cn = next((v for rdn in peer.get("subject", ()) for k, v in rdn if k == "commonName"), "")
    head = await reader.readuntil(b"\r\n\r\n")
    lines = [ln for ln in head.decode("latin-1").split("\r\n") if ln and not ln.lower().startswith(("x-client-cert-", "connection:"))]
    lines[1:1] = [f"X-Client-Cert-Fingerprint: {fp}", f"X-Client-Cert-Subject: CN={cn}", "Connection: close"]
    length = next((int(ln.split(":", 1)[1]) for ln in lines if ln.lower().startswith("content-length:")), 0)
    body = await reader.readexactly(length) if length else b""
    ur, uw = await asyncio.open_connection(*upstream)
    uw.write(("\r\n".join(lines) + "\r\n\r\n").encode("latin-1") + body)
    await uw.drain()
    data = await ur.read()
    writer.write(data)
    await writer.drain()
    uw.close()
    writer.close()


async def serve(port: int, upstream: tuple[str, int], ctx: ssl.SSLContext) -> asyncio.base_events.Server:
    return await asyncio.start_server(lambda r, w: handle(r, w, upstream), "127.0.0.1", port, ssl=ctx)


if __name__ == "__main__":
    d = sys.argv[1] if len(sys.argv) > 1 else "ops/pki/out"
    ctx = context(f"{d}/ca.crt", f"{d}/localhost.crt", f"{d}/localhost.key", f"{d}/ca.crl")

    async def main() -> None:
        s = await serve(8443, ("127.0.0.1", 8000), ctx)
        async with s:
            await s.serve_forever()

    asyncio.run(main())
