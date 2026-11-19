#!/usr/bin/env python3
"""uxp proxy-router — SOCKS5 front that picks a live backend by priority.

Priorities: high > medium > low. Within the same band, first healthy wins.
Emits JSONL logs under --log-dir for later availability analytics.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import socket
import struct
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

PRI_RANK = {"high": 0, "medium": 1, "low": 2}


@dataclass
class Backend:
    priority: str
    host: str
    port: int
    ok: bool = False
    last_check: float = 0.0
    last_ok: float = 0.0
    fail_count: int = 0
    ok_count: int = 0

    @property
    def key(self) -> str:
        return f"{self.host}:{self.port}"

    @property
    def label(self) -> str:
        return f"{self.priority}:{self.key}"


@dataclass
class Stats:
    picks: dict[str, int] = field(default_factory=dict)
    fails: dict[str, int] = field(default_factory=dict)


class Router:
    def __init__(self, backends: list[Backend], log_dir: Path, check_interval: float = 15.0):
        self.backends = backends
        self.log_dir = log_dir
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.check_interval = check_interval
        self.stats = Stats()
        self._event_log = self.log_dir / "events.jsonl"
        self._health_log = self.log_dir / "health.jsonl"
        self.log = logging.getLogger("proxy-router")

    def emit(self, path: Path, obj: dict) -> None:
        obj = {"ts": time.time(), **obj}
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(obj, ensure_ascii=False) + "\n")

    async def check_one(self, b: Backend) -> None:
        """Mark backend healthy only if SOCKS5 CONNECT to 1.1.1.1:443 succeeds.

        A listen-only check is not enough: ss-local/xray can accept locally while
        the remote tier is firewalled/dead, which made the router stick on
        high-priority but unusable backends.
        """
        t0 = time.time()
        ok = False
        writer = None
        try:
            fut = asyncio.open_connection(b.host, b.port)
            reader, writer = await asyncio.wait_for(fut, timeout=3.0)
            # SOCKS5 greeting (no auth)
            writer.write(b"\x05\x01\x00")
            await writer.drain()
            resp = await asyncio.wait_for(reader.readexactly(2), timeout=3.0)
            if resp != b"\x05\x00":
                raise RuntimeError("socks auth rejected")
            # CONNECT 1.1.1.1:443 — verifies the remote path, not just local listen
            req = b"\x05\x01\x00\x01" + socket.inet_aton("1.1.1.1") + struct.pack("!H", 443)
            writer.write(req)
            await writer.drain()
            reply = await asyncio.wait_for(reader.readexactly(10), timeout=5.0)
            ok = len(reply) >= 2 and reply[1] == 0
        except Exception:
            ok = False
        finally:
            if writer is not None:
                try:
                    writer.close()
                    await writer.wait_closed()
                except Exception:
                    pass
        b.last_check = time.time()
        b.ok = ok
        if ok:
            b.ok_count += 1
            b.last_ok = b.last_check
            b.fail_count = 0
        else:
            b.fail_count += 1
        self.emit(
            self._health_log,
            {
                "event": "health",
                "backend": b.key,
                "priority": b.priority,
                "ok": ok,
                "latency_ms": round((time.time() - t0) * 1000, 1),
                "fail_count": b.fail_count,
                "ok_count": b.ok_count,
            },
        )

    async def health_loop(self) -> None:
        while True:
            await asyncio.gather(*(self.check_one(b) for b in self.backends))
            await asyncio.sleep(self.check_interval)

    def pick(self) -> Optional[Backend]:
        healthy = [b for b in self.backends if b.ok]
        pool = healthy or self.backends  # last resort: try even if unchecked
        pool = sorted(pool, key=lambda b: (PRI_RANK.get(b.priority, 9), -b.last_ok))
        return pool[0] if pool else None

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        peer = writer.get_extra_info("peername")
        b = self.pick()
        if not b:
            self.emit(self._event_log, {"event": "no_backend", "peer": peer})
            writer.close()
            return
        self.stats.picks[b.key] = self.stats.picks.get(b.key, 0) + 1
        t0 = time.time()
        try:
            br, bw = await asyncio.wait_for(
                asyncio.open_connection(b.host, b.port), timeout=5.0
            )
        except Exception as e:
            self.stats.fails[b.key] = self.stats.fails.get(b.key, 0) + 1
            b.ok = False
            self.emit(
                self._event_log,
                {
                    "event": "connect_fail",
                    "backend": b.key,
                    "priority": b.priority,
                    "peer": peer,
                    "error": str(e),
                },
            )
            # try next lower
            for alt in sorted(
                [x for x in self.backends if x is not b],
                key=lambda x: PRI_RANK.get(x.priority, 9),
            ):
                try:
                    br, bw = await asyncio.wait_for(
                        asyncio.open_connection(alt.host, alt.port), timeout=5.0
                    )
                    b = alt
                    self.stats.picks[b.key] = self.stats.picks.get(b.key, 0) + 1
                    break
                except Exception:
                    continue
            else:
                writer.close()
                return

        self.emit(
            self._event_log,
            {
                "event": "pick",
                "backend": b.key,
                "priority": b.priority,
                "peer": peer,
            },
        )

        async def pipe(src: asyncio.StreamReader, dst: asyncio.StreamWriter) -> None:
            try:
                while True:
                    data = await src.read(65536)
                    if not data:
                        break
                    dst.write(data)
                    await dst.drain()
            except Exception:
                pass
            finally:
                try:
                    dst.close()
                except Exception:
                    pass

        await asyncio.gather(pipe(reader, bw), pipe(br, writer))
        self.emit(
            self._event_log,
            {
                "event": "close",
                "backend": b.key,
                "priority": b.priority,
                "peer": peer,
                "duration_ms": round((time.time() - t0) * 1000, 1),
            },
        )

    async def run(self, host: str, port: int) -> None:
        # initial health
        await asyncio.gather(*(self.check_one(b) for b in self.backends))
        asyncio.create_task(self.health_loop())
        server = await asyncio.start_server(self.handle, host, port)
        addrs = ", ".join(str(s.getsockname()) for s in server.sockets or [])
        self.log.info("listening %s backends=%s", addrs, [b.label for b in self.backends])
        async with server:
            await server.serve_forever()


def parse_backends(spec: str) -> list[Backend]:
    """priority:host:port,...  e.g. high:127.0.0.1:5275,low:127.0.0.1:5271"""
    out: list[Backend] = []
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        pri, rest = part.split(":", 1)
        host, port_s = rest.rsplit(":", 1)
        out.append(Backend(priority=pri.strip(), host=host.strip(), port=int(port_s)))
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description="uxp proxy-router")
    ap.add_argument("--listen", default="0.0.0.0:1080")
    ap.add_argument(
        "--backends",
        required=True,
        help="priority:host:port,... (priority=high|medium|low)",
    )
    ap.add_argument("--log-dir", default="/var/log/uxp/proxy-router")
    ap.add_argument("--check-interval", type=float, default=15.0)
    args = ap.parse_args()

    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"
    )
    host, port_s = args.listen.rsplit(":", 1)
    backends = parse_backends(args.backends)
    if not backends:
        raise SystemExit("no backends")
    router = Router(backends, Path(args.log_dir), check_interval=args.check_interval)
    asyncio.run(router.run(host, int(port_s)))


if __name__ == "__main__":
    main()
