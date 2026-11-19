"""Serv uxpserv JSON report (local path or remote SSH)."""
from __future__ import annotations

import re
from typing import Any

from uxp.core.instance import Instance
from uxp.deploy.ssh import SSHTarget
from uxp.diagnose.serv import collect_remote_serv_status, collect_serv_status
from uxp.report.schema import REPORT_VERSION, serv_port


def report_serv(inst: Instance) -> dict[str, Any]:
    """Structured JSON report for a local uxpserv instance directory."""
    from uxp.report.metrics import enrich_ports, format_bytes

    base = collect_serv_status(inst)
    port_nums = [int(p["port"]) for p in base.get("ports") or []]
    metrics = enrich_ports(port_nums)
    ports = []
    for p in base.get("ports") or []:
        port = int(p["port"])
        m = metrics.get(port) or {}
        ports.append(
            serv_port(
                port=port,
                listening=bool(p.get("listening")),
                pid=m.get("pid"),
                process=m.get("process"),
                connections=m.get("connections"),
                rx_bytes=m.get("rx_bytes"),
                tx_bytes=m.get("tx_bytes"),
                rx_human=format_bytes(m.get("rx_bytes")),
                tx_human=format_bytes(m.get("tx_bytes")),
            )
        )
    up = sum(1 for p in ports if p["listening"])
    nft = _parse_nft(base.get("nft") or "")
    processes = _parse_processes(base.get("processes") or "")
    connections = _parse_connections(base.get("connections") or "")

    return {
        "report_version": REPORT_VERSION,
        "role": "serv",
        "remote": False,
        "name": base.get("name"),
        "path": base.get("path"),
        "mode": base.get("mode"),
        "ports": ports,
        "nft": nft,
        "processes": processes,
        "connections": connections,
        "service_text": base.get("service") or "",
        "health": {
            "ok": up > 0,
            "ports_up": up,
            "ports_total": len(ports),
            "headline": f"{base.get('name')} · {up}/{len(ports)} ports up · mode={base.get('mode')}",
        },
        "controls": [
            "up",
            "down",
            "restart",
            "logs",
            "status",
            "nft-status",
            "nft-load",
            "nft-unload",
        ],
    }


def report_remote_serv(target: SSHTarget, remote_path: str) -> dict[str, Any]:
    """SSH remote diagnose as structured JSON (sections + parsed listen lines)."""
    from uxp.report.metrics import format_bytes

    raw = collect_remote_serv_status(target, remote_path)
    output = raw.get("output") or ""
    sections = _parse_sections(output)
    by_port: dict[int, dict[str, Any]] = {}
    conn_counts: dict[int, int] = {}
    for sec in sections:
        if sec["id"] in ("listen", "listening"):
            for line in sec.get("lines") or []:
                m = re.search(r":(\d+)\b", line)
                if not m:
                    continue
                port = int(m.group(1))
                info = by_port.setdefault(port, {"listening": True})
                um = re.search(r'users:\(\("([^"]+)",pid=(\d+)', line)
                if um:
                    info["process"] = um.group(1)
                    info["pid"] = int(um.group(2))
        elif sec["id"] in ("conns", "connections"):
            for line in sec.get("lines") or []:
                m = re.search(r":(\d+)\b", line)
                if m:
                    port = int(m.group(1))
                    conn_counts[port] = conn_counts.get(port, 0) + 1
    listen = []
    for port, info in sorted(by_port.items()):
        listen.append(
            serv_port(
                port=port,
                listening=True,
                pid=info.get("pid"),
                process=info.get("process"),
                connections=conn_counts.get(port, 0),
                rx_bytes=None,
                tx_bytes=None,
                rx_human=format_bytes(None),
                tx_human=format_bytes(None),
            )
        )
    up = len(listen)
    return {
        "report_version": REPORT_VERSION,
        "role": "serv",
        "remote": True,
        "host": target.host,
        "path": remote_path,
        "rc": raw.get("rc"),
        "sections": sections,
        "ports": listen,
        "health": {
            "ok": (raw.get("rc") or 0) == 0,
            "ports_up": up,
            "ports_total": up,
            "headline": f"Remote {target.host} {remote_path} · rc={raw.get('rc')}",
        },
        "controls": ["refresh", "deploy", "undeploy"],
        "output": output,
    }


def _parse_sections(text: str) -> list[dict[str, Any]]:
    parts = re.split(r"^=== (.+?) ===\s*$", text, flags=re.M)
    out: list[dict[str, Any]] = []
    if parts and parts[0].strip():
        out.append({"id": "preamble", "title": "Output", "body": parts[0].strip(), "lines": parts[0].strip().splitlines()})
    for i in range(1, len(parts), 2):
        title = parts[i]
        body = (parts[i + 1] if i + 1 < len(parts) else "").strip()
        out.append(
            {
                "id": re.sub(r"\s+", "-", title.lower()),
                "title": title,
                "body": body,
                "lines": body.splitlines() if body else [],
            }
        )
    return out


def _parse_nft(text: str) -> dict[str, Any]:
    rules = []
    for line in text.splitlines():
        m = re.match(r"^\s*(on|---|\S+)\s+(allow|deny)\s+(.+)$", line, re.I)
        if m:
            status = m.group(1)
            rules.append(
                {
                    "status": "on" if status == "on" else ("off" if status == "---" else status),
                    "action": m.group(2).lower(),
                    "spec": m.group(3).strip(),
                    "summary": line.strip(),
                }
            )
    return {"rules": rules, "raw": text, "loaded": any(r["status"] == "on" for r in rules)}


def _parse_processes(text: str) -> dict[str, Any]:
    rows = []
    for line in text.splitlines():
        if not line.strip() or line.startswith("USER"):
            continue
        parts = line.split()
        if len(parts) < 11:
            continue
        rows.append(
            {
                "user": parts[0],
                "pid": parts[1],
                "cpu": parts[2],
                "mem": parts[3],
                "cmd": " ".join(parts[10:]),
            }
        )
    return {"rows": rows, "raw": text}


def _parse_connections(text: str) -> dict[str, Any]:
    rows = []
    for line in text.splitlines():
        if not line.strip() or line.startswith("State"):
            continue
        parts = line.split()
        if len(parts) >= 5:
            rows.append({"state": parts[0], "local": parts[3], "peer": parts[4]})
    return {"rows": rows, "raw": text}
