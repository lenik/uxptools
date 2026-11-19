"""Collect local uxplocal status for uxpmon."""
from __future__ import annotations

import json
import socket
import subprocess
import time
from pathlib import Path
from typing import Any

from uxp.core.instance import Instance, Role, list_instances, resolve_instance
from uxp.lifecycle import ops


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

    for i, port in enumerate(inst.socks_ports(), start=1):
        ch = {
            "tier": i,
            "port": port,
            "listening": _port_open("127.0.0.1", port),
            "latency_ms": None,
        }
        info["channels"].append(ch)

    rport = inst.router_port()
    if rport:
        info["router"] = {
            "port": rport,
            "listening": _port_open("127.0.0.1", rport),
            "selection": _read_router_selection(inst.path),
        }
    return info


def probe_latency(inst: Instance, *, host: str = "www.baidu.com", timeout: float = 3.0) -> dict[int, float | None]:
    """Rough TCP connect latency via each local SOCKS is heavy; probe local listen + optional curl."""
    out: dict[int, float | None] = {}
    for port in inst.socks_ports():
        out[port] = _connect_ms("127.0.0.1", port, timeout=timeout)
    return out


def _port_open(host: str, port: int, timeout: float = 0.4) -> bool:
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
