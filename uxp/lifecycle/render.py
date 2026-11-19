"""Render instance conf JSON (Python port of scripts/render-*.sh)."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

from uxp.util.envfile import load_env


def _source_tier(path: Path) -> dict[str, str]:
    return load_env(path)


def render_uxplocal(inst_dir: Path, out_dir: Path | None = None) -> None:
    inst_dir = Path(inst_dir)
    out_dir = Path(out_dir or inst_dir / "conf")
    out_dir.mkdir(parents=True, exist_ok=True)
    env = load_env(inst_dir / ".env")
    remote = env.get("REMOTE", "kr1")
    port_base = env.get("PORT_BASE")
    if not port_base:
        raise ValueError(f"PORT_BASE missing in {inst_dir}/.env")

    for tier in (1, 2, 3, 4):
        envf = inst_dir / "conf" / "tiers" / f"{tier}.env"
        if not envf.is_file():
            continue
        t = _source_tier(envf)
        if t.get("MODE") == "reality":
            continue
        from uxp.tiers import local_port as tier_local_port, remote_port_for

        local_port = tier_local_port(port_base, tier)
        server = t.get("SERVER") or remote
        remote_port = t.get("REMOTE_PORT")
        if not remote_port:
            remote_port = str(remote_port_for(tier))
        cfg: dict = {
            "server": server,
            "server_port": int(remote_port),
            "local_address": "0.0.0.0",
            "local_port": local_port,
            "password": t["PASSWORD"],
            "method": t["METHOD"],
            "timeout": 60,
            "mode": "tcp_and_udp",
        }
        plugin = t.get("PLUGIN", "")
        opts = t.get("PLUGIN_OPTS", "").strip().strip('"')
        if plugin:
            cfg["plugin"] = plugin.replace("ss-v2ray-plugin", "v2ray-plugin")
            if opts:
                cfg["plugin_opts"] = opts
        out = out_dir / f"ssl{tier}.json"
        out.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")

    # reality client
    rin = inst_dir / "conf" / "reality-client.json.in"
    if rin.is_file():
        from uxp.tiers import local_port as tier_local_port, remote_port_for

        local_port = tier_local_port(port_base, 5)
        t5 = _source_tier(inst_dir / "conf" / "tiers" / "5.env") if (inst_dir / "conf" / "tiers" / "5.env").is_file() else {}
        remote_port = t5.get("REMOTE_PORT") or str(remote_port_for(5))
        text = rin.read_text(encoding="utf-8")
        text = (
            text.replace("@LOCAL_PORT@", str(local_port))
            .replace("@SERVER@", remote)
            .replace("@REMOTE_PORT@", str(remote_port))
        )
        (out_dir / "reality-client.json").write_text(text, encoding="utf-8")


def render_uxpserv(inst_dir: Path, out_dir: Path | None = None) -> None:
    inst_dir = Path(inst_dir)
    out_dir = Path(out_dir or inst_dir / "conf")
    out_dir.mkdir(parents=True, exist_ok=True)
    tiers = inst_dir / "conf" / "tiers"
    if not tiers.is_dir():
        return
    # Drop stale ss-*.json from prior port layouts / tier counts
    for stale in out_dir.glob("ss-*.json"):
        stale.unlink(missing_ok=True)
    for envf in sorted(tiers.glob("*.env")):
        base = envf.stem
        if not re.fullmatch(r"[0-9]+", base):
            continue
        t = _source_tier(envf)
        mode = (t.get("MODE") or "").lower()
        method = (t.get("METHOD") or "").lower()
        # Reality / Xray-managed profiles are not ss-server JSON
        if mode in ("reality", "xray") or method == "reality":
            continue
        if "PASSWORD" not in t or "METHOD" not in t:
            continue
        cfg: dict = {
            "server": t.get("BIND", "0.0.0.0"),
            "server_port": int(base),
            "password": t["PASSWORD"],
            "method": t["METHOD"],
            "timeout": 60,
            "mode": "tcp_and_udp",
        }
        plugin = t.get("PLUGIN", "")
        opts = t.get("PLUGIN_OPTS", "").strip().strip('"')
        if plugin:
            cfg["plugin"] = plugin.replace("ss-v2ray-plugin", "v2ray-plugin")
            if opts:
                cfg["plugin_opts"] = opts
        (out_dir / f"ss-{base}.json").write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")

    reality = inst_dir / "conf" / "reality-server.json"
    if reality.is_file() and reality.resolve() != (out_dir / "reality-server.json").resolve():
        (out_dir / "reality-server.json").write_text(reality.read_text(encoding="utf-8"), encoding="utf-8")
