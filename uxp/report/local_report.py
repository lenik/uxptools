"""Local uxplocal JSON report."""
from __future__ import annotations

from typing import Any

from uxp.core.instance import Instance, Role, list_instances
from uxp.monitor.local import collect_local_status, probe_latency
from uxp.report.schema import REPORT_VERSION, tier_channel


def report_local(inst: Instance, *, probe: bool = True) -> dict[str, Any]:
    """Full structured report for one uxplocal instance."""
    base = collect_local_status(inst)
    latency: dict[int, float | None] = {}
    if probe:
        latency = probe_latency(inst)

    from uxp.report.metrics import enrich_ports, format_bytes

    ports = [int(ch["port"]) for ch in (base.get("channels") or [])]
    metrics = enrich_ports(ports)

    channels = []
    for ch in base.get("channels") or []:
        port = int(ch["port"])
        lat = latency.get(port)
        m = metrics.get(port) or {}
        channels.append(
            tier_channel(
                tier=int(ch["tier"]),
                port=port,
                listening=bool(ch.get("listening")),
                latency_ms=round(lat, 3) if isinstance(lat, (int, float)) else None,
                pid=m.get("pid"),
                process=m.get("process"),
                connections=m.get("connections"),
                rx_bytes=m.get("rx_bytes"),
                tx_bytes=m.get("tx_bytes"),
                rx_human=format_bytes(m.get("rx_bytes")),
                tx_human=format_bytes(m.get("tx_bytes")),
            )
        )

    router_raw = base.get("router") or {}
    selection = router_raw.get("selection")
    router = None
    if router_raw:
        router = {
            "port": router_raw.get("port"),
            "listening": bool(router_raw.get("listening")),
            "state": "up" if router_raw.get("listening") else "down",
            "selection": selection,
            "selection_label": _selection_label(selection, base.get("port_base")),
            "summary": (
                f"Router :{router_raw.get('port')} up · selected {selection or '—'}"
                if router_raw.get("listening")
                else f"Router :{router_raw.get('port') or '?'} down"
            ),
        }

    up = sum(1 for c in channels if c["listening"])
    remote_ip = (inst.env.get("REMOTE_IP") or "").strip() or None
    # Prefer REMOTE name; fall back to REMOTE_IP
    target = base.get("remote") or remote_ip
    report: dict[str, Any] = {
        "report_version": REPORT_VERSION,
        "role": "local",
        "name": base["name"],
        "path": base["path"],
        "mode": base.get("mode"),
        "remote": base.get("remote"),
        "remote_ip": remote_ip,
        "target": target,
        "port_base": base.get("port_base"),
        "router_port": base.get("router_port"),
        "channels": channels,
        "router": router,
        "health": {
            # ok = instance running (any channel); complete = all tiers listening
            "ok": up > 0 and (not router or router["listening"]),
            "complete": up == len(channels) and (not router or router["listening"]),
            "channels_up": up,
            "channels_total": len(channels),
            "router_up": bool(router and router["listening"]),
            "headline": (
                f"{base['name']} · {up}/{len(channels)} channels up · "
                f"mode={base.get('mode')} · remote={base.get('remote') or '—'}"
            ),
        },
        "service_text": base.get("service") or "",
        "service": _parse_service(base.get("service") or ""),
        "controls": [
            "up",
            "down",
            "restart",
            "probe",
            "logs",
            "status",
            "install",
            "remove",
        ],
        "latency_ms": {str(k): v for k, v in latency.items()},
    }
    try:
        from uxp.lifecycle.service import service_state

        report["os_service"] = service_state(inst)
    except Exception as e:
        report["os_service"] = {
            "state": "failed",
            "name": None,
            "kind": None,
            "detail": str(e),
        }
    return report


def report_all_local(*, root: str | None = None, probe: bool = False) -> list[dict[str, Any]]:
    return [report_local(i, probe=probe) for i in list_instances(Role.LOCAL, root=root)]


def _selection_label(sel: Any, port_base: str | None) -> str:
    if not sel:
        return "none"
    s = str(sel)
    if not port_base:
        return s
    import re

    from uxp.tiers import TIER_META, local_port

    m = re.search(r":(\d+)$", s)
    if not m:
        return s
    port = int(m.group(1))
    for tier in range(1, 11):
        if local_port(port_base, tier) == port:
            meta = TIER_META.get(tier)
            extra = f" · {meta['label']}" if meta else ""
            return f"{s} (tier {tier}{extra})"
    return s


def _parse_service(text: str) -> dict[str, Any]:
    docker: list[str] = []
    listen: list[str] = []
    other: list[str] = []
    section = "other"
    for line in text.splitlines():
        if "host ports" in line.lower() or line.startswith("---"):
            section = "listen"
            continue
        if line.startswith("NAME") or " Up " in line or line.startswith("uxplocal"):
            section = "docker"
        if section == "docker" and line.strip():
            docker.append(line)
        elif section == "listen" and "LISTEN" in line:
            listen.append(line.strip())
        elif line.strip() and not line.startswith("make:"):
            other.append(line)
    return {"docker_rows": docker, "listen_lines": listen, "other_lines": other[:40]}
