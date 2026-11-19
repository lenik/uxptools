"""Shared schema helpers for JSON reports (web backend / uxpdiag / uxpmon)."""
from __future__ import annotations

from typing import Any

from uxp.tiers import TIER_META

REPORT_VERSION = 1


def tier_channel(
    *,
    tier: int,
    port: int,
    listening: bool,
    latency_ms: float | None = None,
) -> dict[str, Any]:
    meta = TIER_META.get(tier, {})
    return {
        "tier": tier,
        "port": port,
        "listening": listening,
        "state": "up" if listening else "down",
        "label": meta.get("label", f"tier {tier}"),
        "tech": meta.get("tech"),
        "priority": meta.get("priority", "—"),
        "remote_port": meta.get("remote_port"),
        "color": meta.get("color"),
        "latency_ms": latency_ms,
        "summary": (
            f"SOCKS :{port} listening → remote :{meta.get('remote_port', '?')}"
            if listening
            else f"SOCKS :{port} not listening"
        ),
    }


def serv_port(*, port: int, listening: bool) -> dict[str, Any]:
    tier = None
    meta: dict[str, Any] = {}
    for t, m in TIER_META.items():
        candidates = {m.get("remote_port"), m.get("backend_port")}
        if port in candidates:
            tier = t
            meta = m
            break
    return {
        "port": port,
        "listening": listening,
        "state": "up" if listening else "down",
        "tier": tier,
        "label": meta.get("label", f"port {port}"),
        "tech": meta.get("tech"),
        "priority": meta.get("priority", "—"),
        "color": meta.get("color"),
        "summary": f"Listening on :{port}" if listening else f"Not listening on :{port}",
    }
