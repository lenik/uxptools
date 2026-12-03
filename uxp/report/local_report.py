"""Local uxplocal JSON report."""
from __future__ import annotations

from typing import Any

from uxp.core.instance import Instance, Role, list_instances
from uxp.monitor.local import collect_local_status, probe_latency
from uxp.report.schema import REPORT_VERSION, tier_channel



def _container_info(inst: Instance) -> dict[str, Any]:
    """Detect Docker container for this instance (docker ps / inspect)."""
    name = (inst.env.get("CONTAINER_NAME") or inst.name or "").strip()
    info: dict[str, Any] = {
        "name": name or None,
        "present": False,
        "running": False,
    }
    if not name:
        return info
    import subprocess

    try:
        cp = subprocess.run(
            ["docker", "inspect", "-f", "{{.State.Status}}|{{.State.Running}}", name],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if cp.returncode != 0:
            return info
        raw = (cp.stdout or "").strip()
        if not raw:
            return info
        parts = raw.split("|", 1)
        status = parts[0].strip().lower() if parts else ""
        running = False
        if len(parts) > 1:
            running = parts[1].strip().lower() in ("true", "1")
        elif status == "running":
            running = True
        info["present"] = True
        info["running"] = running
        info["status"] = status or None
    except Exception as e:
        info["detail"] = str(e)
    return info


def _controls_for(inst: Instance, container: dict[str, Any] | None = None) -> list[str]:
    base = ["up", "down", "restart", "probe", "logs", "status"]
    c = container or {}
    # Docker instances (MODE=docker or container already in docker ps): no OS service ops.
    if (inst.mode or "").lower() == "docker" or c.get("present"):
        return base
    return base + ["install", "remove"]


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
        "controls": _controls_for(inst),
        "latency_ms": {str(k): v for k, v in latency.items()},
    }
    container = _container_info(inst)
    report["container"] = container
    report["controls"] = _controls_for(inst, container)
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




def stream_report_local(inst: Instance, *, probe: bool = False):
    """Yield progressive report events: meta → channel×N → router → done.

    Designed for web LocalDetail so tier icons / channel rows can appear
    one-by-one instead of waiting for the full JSON blob.
    """
    inst.reload()
    # Fast path: listen snapshot + ports before heavy docker status / metrics.
    from uxp.monitor.local import _listening_ports, _read_router_selection, probe_latency
    from uxp.report.metrics import enrich_ports, format_bytes

    listening = _listening_ports()
    ports = list(inst.socks_ports())
    remote_ip = (inst.env.get("REMOTE_IP") or "").strip() or None
    target = inst.remote or remote_ip

    meta = {
        "event": "meta",
        "report_version": REPORT_VERSION,
        "role": "local",
        "name": inst.name,
        "path": str(inst.path),
        "mode": inst.mode,
        "remote": inst.remote,
        "remote_ip": remote_ip,
        "target": target,
        "port_base": inst.port_base,
        "router_port": inst.router_port(),
        "channels": [],
        "router": None,
        "health": {
            "ok": False,
            "complete": False,
            "channels_up": 0,
            "channels_total": len(ports) or 10,
            "router_up": False,
            "headline": f"{inst.name} · scanning tiers…",
        },
        "controls": _controls_for(inst),
        "service_text": "",
        "service": {"docker_rows": [], "listen_lines": [], "other_lines": []},
        "os_service": None,
        "latency_ms": {},
    }
    container = _container_info(inst)
    meta["container"] = container
    meta["controls"] = _controls_for(inst, container)
    yield meta

    latency: dict[int, float | None] = {}
    if probe:
        latency = probe_latency(inst)

    metrics = enrich_ports(ports) if ports else {}
    channels: list[dict[str, Any]] = []
    for i, port in enumerate(ports, start=1):
        lat = latency.get(port)
        m = metrics.get(port) or {}
        ch = tier_channel(
            tier=i,
            port=port,
            listening=port in listening,
            latency_ms=round(lat, 3) if isinstance(lat, (int, float)) else None,
            pid=m.get("pid"),
            process=m.get("process"),
            connections=m.get("connections"),
            rx_bytes=m.get("rx_bytes"),
            tx_bytes=m.get("tx_bytes"),
            rx_human=format_bytes(m.get("rx_bytes")),
            tx_human=format_bytes(m.get("tx_bytes")),
        )
        channels.append(ch)
        up = sum(1 for c in channels if c["listening"])
        yield {
            "event": "channel",
            "channel": ch,
            "health": {
                "ok": up > 0,
                "complete": False,
                "channels_up": up,
                "channels_total": len(ports),
                "router_up": False,
                "headline": f"{inst.name} · {up}/{len(ports)} channels · scanning tier {i}/{len(ports)}",
            },
        }

    rport = inst.router_port()
    router = None
    if rport:
        selection = _read_router_selection(inst.path)
        router = {
            "port": rport,
            "listening": rport in listening,
            "state": "up" if rport in listening else "down",
            "selection": selection,
            "selection_label": _selection_label(selection, inst.port_base),
            "summary": (
                f"Router :{rport} up · selected {selection or '—'}"
                if rport in listening
                else f"Router :{rport} down"
            ),
        }
        yield {"event": "router", "router": router}

    # Heavier bits after channels are already visible.
    service_text = ""
    try:
        from uxp.lifecycle import ops

        service_text = ops.status(inst)
    except Exception as e:
        service_text = str(e)

    os_service: dict[str, Any]
    try:
        from uxp.lifecycle.service import service_state

        os_service = service_state(inst)
    except Exception as e:
        os_service = {"state": "failed", "name": None, "kind": None, "detail": str(e)}

    up = sum(1 for c in channels if c["listening"])
    report = {
        "report_version": REPORT_VERSION,
        "role": "local",
        "name": inst.name,
        "path": str(inst.path),
        "mode": inst.mode,
        "remote": inst.remote,
        "remote_ip": remote_ip,
        "target": target,
        "port_base": inst.port_base,
        "router_port": rport,
        "channels": channels,
        "router": router,
        "health": {
            "ok": up > 0 and (not router or router["listening"]),
            "complete": up == len(channels) and (not router or router["listening"]),
            "channels_up": up,
            "channels_total": len(channels),
            "router_up": bool(router and router["listening"]),
            "headline": (
                f"{inst.name} · {up}/{len(channels)} channels up · "
                f"mode={inst.mode} · remote={inst.remote or '—'}"
            ),
        },
        "service_text": service_text,
        "service": _parse_service(service_text),
        "controls": _controls_for(inst, container),
        "latency_ms": {str(k): v for k, v in latency.items()},
        "os_service": os_service,
        "container": container,
    }
    yield {"event": "done", "report": report}


def print_stream_report_local(inst: Instance, *, probe: bool = False) -> None:
    """NDJSON lines on stdout for the web backend SSE bridge."""
    import json
    import sys

    for ev in stream_report_local(inst, probe=probe):
        sys.stdout.write(json.dumps(ev, ensure_ascii=False) + "\n")
        sys.stdout.flush()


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
