#!/usr/bin/env python3
"""Local 分流 DNS (UDP).

Modes:
  global — all queries via SOCKS to remote DNS (TCP) or fail to direct remote
  smart  — GFW domains via remote DNS through SOCKS; else direct DNS
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import socket
import struct
from pathlib import Path

log = logging.getLogger("split-dns")


def load_domains(path: Path) -> set[str]:
    out: set[str] = set()
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip().lower()
        if not line or line.startswith("#"):
            continue
        out.add(line.lstrip("."))
    return out


def domain_match(host: str, domains: set[str]) -> bool:
    h = host.lower().rstrip(".")
    if h in domains:
        return True
    parts = h.split(".")
    for i in range(len(parts) - 1):
        if ".".join(parts[i:]) in domains:
            return True
    return False


def qname_from_query(data: bytes) -> str | None:
    if len(data) < 12:
        return None
    i = 12
    labels: list[str] = []
    try:
        while i < len(data):
            ln = data[i]
            if ln == 0:
                break
            if ln & 0xC0:
                break
            i += 1
            labels.append(data[i : i + ln].decode("idna", errors="replace"))
            i += ln
        return ".".join(labels) if labels else None
    except Exception:
        return None


async def dns_query_udp(server: str, port: int, query: bytes, timeout: float = 5.0) -> bytes:
    loop = asyncio.get_event_loop()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setblocking(False)
    try:
        await loop.sock_sendto(sock, query, (server, port))
        data, _ = await asyncio.wait_for(loop.sock_recvfrom(sock, 4096), timeout=timeout)
        return data
    finally:
        sock.close()


async def dns_query_tcp_via_socks(
    socks_host: str,
    socks_port: int,
    dns_host: str,
    dns_port: int,
    query: bytes,
    timeout: float = 8.0,
) -> bytes:
    r, w = await asyncio.wait_for(
        asyncio.open_connection(socks_host, socks_port), timeout=timeout
    )
    try:
        w.write(b"\x05\x01\x00")
        await w.drain()
        resp = await asyncio.wait_for(r.readexactly(2), timeout=timeout)
        if resp != b"\x05\x00":
            raise RuntimeError("socks auth")
        hb = dns_host.encode()
        w.write(b"\x05\x01\x00\x03" + bytes([len(hb)]) + hb + struct.pack("!H", dns_port))
        await w.drain()
        hdr = await asyncio.wait_for(r.readexactly(4), timeout=timeout)
        if hdr[1] != 0:
            raise RuntimeError(f"socks rep={hdr[1]}")
        atyp = hdr[3]
        if atyp == 1:
            await r.readexactly(6)
        elif atyp == 3:
            ln = (await r.readexactly(1))[0]
            await r.readexactly(ln + 2)
        elif atyp == 4:
            await r.readexactly(18)
        payload = struct.pack("!H", len(query)) + query
        w.write(payload)
        await w.drain()
        ln_b = await asyncio.wait_for(r.readexactly(2), timeout=timeout)
        (ln,) = struct.unpack("!H", ln_b)
        return await asyncio.wait_for(r.readexactly(ln), timeout=timeout)
    finally:
        w.close()


class DnsServer(asyncio.DatagramProtocol):
    def __init__(self, args: argparse.Namespace, domains: set[str]):
        self.args = args
        self.domains = domains
        self.transport: asyncio.DatagramTransport | None = None
        sh, _, sp = (args.upstream_socks or "127.0.0.1:0").rpartition(":")
        self.socks_host = sh or "127.0.0.1"
        self.socks_port = int(sp) if sp and sp != "0" else 0

    def connection_made(self, transport: asyncio.BaseTransport) -> None:
        self.transport = transport  # type: ignore

    def datagram_received(self, data: bytes, addr: tuple) -> None:
        asyncio.create_task(self._handle(data, addr))

    async def _handle(self, data: bytes, addr: tuple) -> None:
        name = qname_from_query(data) or ""
        use_proxy = False
        if self.args.mode == "global":
            use_proxy = bool(self.socks_port)
        elif self.args.mode == "smart":
            use_proxy = bool(self.socks_port) and domain_match(name, self.domains)
        try:
            if use_proxy:
                ans = await dns_query_tcp_via_socks(
                    self.socks_host,
                    self.socks_port,
                    self.args.remote_dns,
                    53,
                    data,
                )
            else:
                ans = await dns_query_udp(self.args.direct_dns, 53, data)
            if self.transport:
                self.transport.sendto(ans, addr)
        except Exception as e:
            log.debug("dns %s fail: %s", name, e)


async def run(args: argparse.Namespace) -> None:
    domains = load_domains(Path(args.data_dir) / "gfw-domains.txt")
    host, _, port_s = args.listen.rpartition(":")
    loop = asyncio.get_event_loop()
    transport, _ = await loop.create_datagram_endpoint(
        lambda: DnsServer(args, domains),
        local_addr=(host or "127.0.0.1", int(port_s)),
    )
    log.info(
        "split-dns mode=%s listen=%s direct=%s remote=%s socks=%s domains=%d",
        args.mode,
        args.listen,
        args.direct_dns,
        args.remote_dns,
        args.upstream_socks,
        len(domains),
    )
    try:
        await asyncio.Future()
    finally:
        transport.close()


def main() -> None:
    ap = argparse.ArgumentParser(description="uxp local 分流 DNS")
    ap.add_argument("--listen", default="127.0.0.1:15353")
    ap.add_argument("--mode", choices=["global", "smart"], default="smart")
    ap.add_argument("--data-dir", default=".")
    ap.add_argument("--direct-dns", default="223.5.5.5")
    ap.add_argument("--remote-dns", default="8.8.8.8")
    ap.add_argument("--upstream-socks", default="", help="host:port of default node SOCKS")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    asyncio.run(run(args))


if __name__ == "__main__":
    main()
