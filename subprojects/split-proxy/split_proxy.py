#!/usr/bin/env python3
"""Local 分流 HTTP+SOCKS5 proxy.

Modes:
  global   — all via upstream SOCKS5
  smart    — GFW domains via upstream; else DIRECT
  foreigns — GeoIP non-CN via upstream; CN DIRECT
"""
from __future__ import annotations

import argparse
import asyncio
import ipaddress
import logging
import struct
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

log = logging.getLogger("split-proxy")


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


def load_cidrs(path: Path) -> list[ipaddress.IPv4Network]:
    nets: list[ipaddress.IPv4Network] = []
    if not path.is_file():
        return nets
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        try:
            nets.append(ipaddress.ip_network(line, strict=False))
        except ValueError:
            continue
    return nets


def domain_match(host: str, domains: set[str]) -> bool:
    h = host.lower().rstrip(".")
    if h in domains:
        return True
    parts = h.split(".")
    for i in range(len(parts) - 1):
        if ".".join(parts[i:]) in domains:
            return True
    return False


def ip_in_cn(ip: str, cn: list[ipaddress.IPv4Network]) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    if addr.version != 4:
        return False  # treat v6 as foreign for now
    return any(addr in n for n in cn)


class SplitProxy:
    def __init__(
        self,
        *,
        mode: str,
        upstream_host: str,
        upstream_port: int,
        domains: set[str],
        cn_nets: list[ipaddress.IPv4Network],
    ):
        self.mode = mode
        self.up_host = upstream_host
        self.up_port = upstream_port
        self.domains = domains
        self.cn_nets = cn_nets

    async def resolve(self, host: str) -> Optional[str]:
        try:
            infos = await asyncio.get_event_loop().getaddrinfo(
                host, None, family=asyncio.socket.AF_INET, type=asyncio.socket.SOCK_STREAM
            )
            if infos:
                return infos[0][4][0]
        except Exception:
            return None
        return None

    async def should_proxy(self, host: str, port: int) -> bool:
        if self.mode == "global":
            return True
        if self.mode == "smart":
            return domain_match(host, self.domains)
        if self.mode == "foreigns":
            # literal IP?
            try:
                ipaddress.ip_address(host)
                return not ip_in_cn(host, self.cn_nets)
            except ValueError:
                pass
            if domain_match(host, self.domains):
                return True  # known foreign domains
            ip = await self.resolve(host)
            if not ip:
                return True  # fail open to proxy for unknown
            return not ip_in_cn(ip, self.cn_nets)
        return False

    async def socks5_connect(
        self, host: str, port: int
    ) -> tuple[asyncio.StreamReader, asyncio.StreamWriter]:
        r, w = await asyncio.open_connection(self.up_host, self.up_port)
        w.write(b"\x05\x01\x00")
        await w.drain()
        resp = await asyncio.wait_for(r.readexactly(2), timeout=10)
        if resp != b"\x05\x00":
            w.close()
            raise RuntimeError("upstream socks auth")
        try:
            hb = host.encode("idna")
        except Exception:
            hb = host.encode("ascii", errors="replace")
        if not hb or len(hb) > 255:
            w.close()
            raise RuntimeError(f"bad socks host {host!r}")
        w.write(b"\x05\x01\x00\x03" + bytes([len(hb)]) + hb + struct.pack("!H", port))
        await w.drain()
        hdr = await asyncio.wait_for(r.readexactly(4), timeout=20)
        if hdr[1] != 0:
            w.close()
            raise RuntimeError(f"upstream connect rep={hdr[1]}")
        atyp = hdr[3]
        if atyp == 1:
            await r.readexactly(6)
        elif atyp == 3:
            ln = (await r.readexactly(1))[0]
            await r.readexactly(ln + 2)
        elif atyp == 4:
            await r.readexactly(18)
        return r, w

    async def direct_connect(
        self, host: str, port: int
    ) -> tuple[asyncio.StreamReader, asyncio.StreamWriter]:
        return await asyncio.open_connection(host, port)

    @staticmethod
    async def pipe(a: asyncio.StreamReader, b: asyncio.StreamWriter) -> None:
        try:
            while True:
                data = await a.read(65536)
                if not data:
                    break
                b.write(data)
                await b.drain()
        except Exception:
            pass
        finally:
            try:
                b.close()
            except Exception:
                pass

    async def open_target(self, host: str, port: int):
        use = await self.should_proxy(host, port)
        if use:
            log.debug("PROXY %s:%s", host, port)
            return await self.socks5_connect(host, port)
        log.debug("DIRECT %s:%s", host, port)
        return await self.direct_connect(host, port)

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            first = await asyncio.wait_for(reader.readexactly(1), timeout=15)
        except Exception:
            writer.close()
            return

        # HTTP
        if first != b"\x05":
            try:
                rest = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=15)
            except Exception:
                writer.close()
                return
            head = first + rest
            try:
                line = head.split(b"\r\n", 1)[0].decode("latin-1", errors="replace")
                method, target, _ = line.split(" ", 2)
            except Exception:
                writer.close()
                return
            leftover = b""
            if method.upper() == "CONNECT":
                hp = target.strip()
                if ":" in hp:
                    host, ps = hp.rsplit(":", 1)
                    port = int(ps)
                else:
                    host, port = hp, 443
            else:
                u = urlparse(target)
                if not u.hostname:
                    writer.write(b"HTTP/1.1 400 Bad Request\r\n\r\n")
                    await writer.drain()
                    writer.close()
                    return
                host = u.hostname
                port = u.port or (443 if u.scheme == "https" else 80)
                path = u.path or "/"
                if u.query:
                    path += "?" + u.query
                headers = head.split(b"\r\n", 1)[1] if b"\r\n" in head else b"\r\n\r\n"
                leftover = f"{method} {path} HTTP/1.1\r\n".encode("latin-1") + headers
            try:
                br, bw = await self.open_target(host, port)
            except Exception as e:
                log.warning("open %s:%s failed: %s", host, port, e)
                writer.write(b"HTTP/1.1 502 Bad Gateway\r\n\r\n")
                await writer.drain()
                writer.close()
                return
            if method.upper() == "CONNECT":
                writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                await writer.drain()
            elif leftover:
                bw.write(leftover)
                await bw.drain()
            await asyncio.gather(self.pipe(reader, bw), self.pipe(br, writer))
            return

        # SOCKS5
        try:
            nmethods = (await reader.readexactly(1))[0]
            await reader.readexactly(nmethods)
            writer.write(b"\x05\x00")
            await writer.drain()
            req = await reader.readexactly(4)
            if req[1] != 1:
                writer.write(b"\x05\x07\x00\x01" + b"\x00" * 6)
                await writer.drain()
                writer.close()
                return
            atyp = req[3]
            if atyp == 1:
                raw = await reader.readexactly(4)
                host = str(ipaddress.IPv4Address(raw))
            elif atyp == 3:
                ln = (await reader.readexactly(1))[0]
                host = (await reader.readexactly(ln)).decode("idna", errors="replace")
            elif atyp == 4:
                raw = await reader.readexactly(16)
                host = str(ipaddress.IPv6Address(raw))
            else:
                writer.close()
                return
            port = struct.unpack("!H", await reader.readexactly(2))[0]
            br, bw = await self.open_target(host, port)
            writer.write(b"\x05\x00\x00\x01\x00\x00\x00\x00\x00\x00")
            await writer.drain()
            await asyncio.gather(self.pipe(reader, bw), self.pipe(br, writer))
        except Exception as e:
            log.debug("socks err: %s", e)
            try:
                writer.close()
            except Exception:
                pass


async def run(args: argparse.Namespace) -> None:
    data = Path(args.data_dir)
    domains = load_domains(data / "gfw-domains.txt")
    cn = load_cidrs(data / "cn-ipv4.txt")
    up = args.upstream
    if up.startswith("socks5://"):
        up = up[len("socks5://") :]
    uh, _, up_s = up.rpartition(":")
    sp = SplitProxy(
        mode=args.mode,
        upstream_host=uh or "127.0.0.1",
        upstream_port=int(up_s),
        domains=domains,
        cn_nets=cn,
    )
    host, _, port_s = args.listen.rpartition(":")
    server = await asyncio.start_server(sp.handle, host or "127.0.0.1", int(port_s))
    addrs = ", ".join(str(s.getsockname()) for s in server.sockets or [])
    log.info("split-proxy mode=%s listen=%s upstream=%s domains=%d cn_cidrs=%d", args.mode, addrs, args.upstream, len(domains), len(cn))
    async with server:
        await server.serve_forever()


def main() -> None:
    ap = argparse.ArgumentParser(description="uxp local 分流 proxy")
    ap.add_argument("--listen", default="127.0.0.1:17890")
    ap.add_argument("--upstream", required=True, help="socks5://host:port or host:port")
    ap.add_argument("--mode", choices=["global", "smart", "foreigns"], default="global")
    ap.add_argument("--data-dir", default=".")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    asyncio.run(run(args))


if __name__ == "__main__":
    main()
