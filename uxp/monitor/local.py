"""Collect local uxplocal status for uxpmon."""
from __future__ import annotations

import json
import socket
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from uxp.core.instance import Instance, Role, list_instances, resolve_instance
from uxp.lifecycle import ops

# One netstat snapshot is much faster than 11× TCP connect timeouts on Windows.
_LISTEN_CACHE: tuple[float, set[int]] | None = None
_LISTEN_TTL = 1.0


def collect_local_status(inst: Instance) -> dict[str, Any]:
    inst.reload()
    info: dict[str, Any] = {
        "name": inst.name,
        "path": str(inst.path),
        "mode": inst.mode,
        "remote": inst.remote,
        "port_base": inst.port_base,
        "router_port": inst.router_port(),
        "channels": [],
        "router": {},
        "service": "",
    }
    try:
        info["service"] = ops.status(inst)
    except Exception as e:
        info["service"] = str(e)

    listening = _listening_ports()
    for i, port in enumerate(inst.socks_ports(), start=1):
        ch = {
            "tier": i,
            "port": port,
            "listening": port in listening,
            "latency_ms": None,
        }
        info["channels"].append(ch)

    rport = inst.router_port()
    if rport:
        info["router"] = {
            "port": rport,
            "listening": rport in listening,
            "selection": _read_router_selection(inst.path),
        }
    return info


def probe_latency(inst: Instance, *, host: str = "www.baidu.com", timeout: float = 3.0) -> dict[int, float | None]:
    """Rough TCP connect latency via each local SOCKS is heavy; probe local listen + optional curl."""
    out: dict[int, float | None] = {}
    for port in inst.socks_ports():
        out[port] = _connect_ms("127.0.0.1", port, timeout=timeout)
    return out


def _listening_ports() -> set[int]:
    """Return local TCP ports currently in LISTEN state (cached briefly)."""
    global _LISTEN_CACHE
    now = time.monotonic()
    if _LISTEN_CACHE and now - _LISTEN_CACHE[0] < _LISTEN_TTL:
        return _LISTEN_CACHE[1]
    ports: set[int] = set()
    try:
        if sys.platform == "win32":
            cp = subprocess.run(
                ["netstat", "-ano", "-p", "tcp"],
                capture_output=True,
                text=True,
                check=False,
                timeout=5,
            )
            for line in (cp.stdout or "").splitlines():
                # TCP    0.0.0.0:50181    0.0.0.0:0    LISTENING    1234
                if "LISTENING" not in line.upper():
                    continue
                parts = line.split()
                if len(parts) < 2:
                    continue
                local = parts[1]
                if ":" not in local:
                    continue
                try:
                    ports.add(int(local.rsplit(":", 1)[-1]))
                except ValueError:
                    continue
        else:
            cp = subprocess.run(
                ["ss", "-lntH"],
                capture_output=True,
                text=True,
                check=False,
                timeout=3,
            )
            if cp.returncode == 0 and (cp.stdout or "").strip():
                for line in cp.stdout.splitlines():
                    # LISTEN 0 128 0.0.0.0:50181 0.0.0.0:*
                    parts = line.split()
                    if len(parts) < 4:
                        continue
                    local = parts[3]
                    if ":" not in local:
                        continue
                    try:
                        ports.add(int(local.rsplit(":", 1)[-1]))
                    except ValueError:
                        continue
            else:
                # Fallback: empty set → per-port connect below if needed
                ports = set()
    except Exception:
        ports = set()
    _LISTEN_CACHE = (now, ports)
    return ports


def _port_open(host: str, port: int, timeout: float = 0.15) -> bool:
    if host in ("127.0.0.1", "localhost", "::1"):
        return port in _listening_ports()
    return _connect_ms(host, port, timeout=timeout) is not None


def _connect_ms(host: str, port: int, timeout: float = 0.4) -> float | None:
    t0 = time.perf_counter()
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return (time.perf_counter() - t0) * 1000.0
    except OSError:
        return None


def _read_router_selection(path: Path) -> str | None:
    events = path / "log" / "proxy-router" / "events.jsonl"
    if not events.is_file():
        return None
    try:
        # last non-empty line
        lines = events.read_text(encoding="utf-8", errors="replace").splitlines()
        for line in reversed(lines):
            line = line.strip()
            if not line:
                continue
            obj = json.loads(line)
            for key in ("selected", "backend", "choice", "target"):
                if key in obj:
                    return str(obj[key])
            return json.dumps(obj)[:120]
    except Exception:
        return None
    return None


def summarize_all(root: str | Path | None = None) -> list[dict[str, Any]]:
    return [collect_local_status(i) for i in list_instances(Role.LOCAL, root=root)]
