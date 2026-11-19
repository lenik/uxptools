"""Discover remote servers referenced by local instance dirs."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from uxp import INSTANCE_ROOT_DEFAULT, LOCAL_PREFIX, SERV_PREFIX
from uxp.util.envfile import load_env


def list_locals_summary(*, root: Path | str | None = None) -> list[dict[str, Any]]:
    """List uxplocal.* with target address for web menu.

    Prefer REMOTE_IP when set, else REMOTE hostname/IP.
    Example: {"name":"uxplocal.1","remote":"kr1","ip":"3.37.84.51","target":"3.37.84.51"}
    """
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    out: list[dict[str, Any]] = []
    if not root.is_dir():
        return out
    for p in sorted(root.iterdir()):
        if not p.is_dir() or not p.name.startswith(LOCAL_PREFIX):
            continue
        env = load_env(p / ".env")
        target_file = _parse_target(p / "TARGET")
        remote = (env.get("REMOTE") or target_file.get("REMOTE") or target_file.get("HOST") or "").strip() or None
        ip = (env.get("REMOTE_IP") or target_file.get("REMOTE_IP") or "").strip() or None
        # Prefer REMOTE name; fall back to REMOTE_IP
        display = remote or ip
        out.append(
            {
                "name": p.name,
                "remote": remote,
                "ip": ip,
                "target": display,
                "port_base": env.get("PORT_BASE"),
                "label": f"{p.name}\n{display}" if display else p.name,
            }
        )
    return out


def list_known_remotes(*, root: Path | str | None = None) -> list[dict[str, Any]]:
    """Scan /home/instance for REMOTE / TARGET / HOST hints.

    Returns unique remotes suitable for uxpdiag / web Diagnose menu.
    """
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    found: dict[str, dict[str, Any]] = {}

    if not root.is_dir():
        return []

    for p in sorted(root.iterdir()):
        if not p.is_dir():
            continue
        if p.name.startswith(LOCAL_PREFIX):
            env = load_env(p / ".env")
            target = _parse_target(p / "TARGET")
            host = env.get("REMOTE") or target.get("REMOTE") or target.get("HOST")
            if not host:
                continue
            key = host.strip()
            entry = found.setdefault(
                key,
                {
                    "host": key,
                    "ip": env.get("REMOTE_IP") or target.get("REMOTE_IP"),
                    "sources": [],
                    "suggested_user": None,
                    "suggested_serv": "uxpserv.1",
                },
            )
            if env.get("REMOTE_IP"):
                entry["ip"] = env["REMOTE_IP"]
            entry["sources"].append({"instance": p.name, "role": "local", "port_base": env.get("PORT_BASE")})
        elif p.name.startswith(SERV_PREFIX):
            target = _parse_target(p / "TARGET")
            host = target.get("HOST")
            if not host:
                continue
            key = host.strip()
            entry = found.setdefault(
                key,
                {
                    "host": key,
                    "ip": None,
                    "sources": [],
                    "suggested_user": None,
                    "suggested_serv": p.name,
                },
            )
            entry["suggested_serv"] = p.name
            entry["sources"].append({"instance": p.name, "role": "serv", "mode": target.get("MODE")})

    for host, entry in found.items():
        # Prefer REMOTE/host name; fall back to REMOTE_IP
        entry["target"] = entry.get("host") or entry.get("ip")
        entry["label"] = entry.get("host") or entry.get("ip") or "?"
        if host in ("jp1",) or str(host).endswith("jp1"):
            entry["suggested_user"] = entry.get("suggested_user") or "lenik2017"
        elif host in ("kr1", "s1", "a10", "sg1"):
            entry["suggested_user"] = entry.get("suggested_user") or "lenik"

    return sorted(found.values(), key=lambda x: x["host"])


def _parse_target(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip()
    return out
