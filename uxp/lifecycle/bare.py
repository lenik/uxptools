"""Bare-metal (systemd) lifecycle for uxplocal / uxpserv instances."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from uxp.core.instance import Role, _parse_name
from uxp.lifecycle.render import render_uxplocal, render_uxpserv
from uxp.util.envfile import load_env


def _unit_prefix(path: Path) -> str:
    return "uxp-" + path.name.replace(".", "-")


def _systemctl(*args: str, user: bool = False) -> int:
    cmd = ["systemctl", "--user"] if user else ["systemctl"]
    return subprocess.call(cmd + list(args))


def _write_serv_units(root: Path) -> list[str]:
    """Install transient unit drop-ins under ~/.config/systemd/user or /etc — prefer user units with sudo fallback."""
    render_uxpserv(root)
    env = load_env(root / ".env")
    prefix = _unit_prefix(root)
    unit_dir = Path.home() / ".config/systemd/user"
    unit_dir.mkdir(parents=True, exist_ok=True)
    started: list[str] = []

    # ss-server per port
    for conf in sorted((root / "conf").glob("ss-*.json")):
        port = conf.stem.split("-", 1)[1]
        unit = f"{prefix}-ss@{port}.service"
        # Use a wrapper oneshot-style simple unit
        body = f"""[Unit]
Description=uxpserv {root.name} ss-server :{port}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory={root}
ExecStart=/usr/bin/ss-server -c {conf} -u
Restart=on-failure
RestartSec=2
StandardOutput=append:{root}/log/ss-{port}.log
StandardError=append:{root}/log/ss-{port}.log

[Install]
WantedBy=default.target
"""
        # Use non-template unit name
        uname = f"{prefix}-ss-{port}.service"
        (unit_dir / uname).write_text(body, encoding="utf-8")
        started.append(uname)

    if shutil.which("xray"):
        for conf, tag in (
            (root / "conf" / "reality-server.json", "xray-reality"),
            (root / "conf" / "xray-extra-server.json", "xray-extra"),
        ):
            if not conf.is_file():
                continue
            uname = f"{prefix}-{tag}.service"
            body = f"""[Unit]
Description=uxpserv {root.name} {tag}
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/xray run -config {conf}
Restart=on-failure
RestartSec=2
StandardOutput=append:{root}/log/{tag}.log
StandardError=append:{root}/log/{tag}.log

[Install]
WantedBy=default.target
"""
            (unit_dir / uname).write_text(body, encoding="utf-8")
            started.append(uname)

    _systemctl("daemon-reload", user=True)
    for u in started:
        _systemctl("enable", "--now", u, user=True)
    return started


def _write_local_units(root: Path) -> list[str]:
    render_uxplocal(root)
    env = load_env(root / ".env")
    port_base = env["PORT_BASE"]
    prefix = _unit_prefix(root)
    unit_dir = Path.home() / ".config/systemd/user"
    unit_dir.mkdir(parents=True, exist_ok=True)
    started: list[str] = []

    for tier in (1, 2, 3, 4):
        conf = root / "conf" / f"ssl{tier}.json"
        if not conf.is_file():
            continue
        uname = f"{prefix}-ssl{tier}.service"
        body = f"""[Unit]
Description=uxplocal {root.name} ss-local tier{tier}
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/ss-local -c {conf} -u
Restart=on-failure
RestartSec=2
StandardOutput=append:{root}/log/ssl{tier}.log
StandardError=append:{root}/log/ssl{tier}.log

[Install]
WantedBy=default.target
"""
        (unit_dir / uname).write_text(body, encoding="utf-8")
        started.append(uname)

    if shutil.which("xray"):
        for conf in [root / "conf" / "reality-client.json", *sorted((root / "conf").glob("xray-t*.json"))]:
            if not conf.is_file():
                continue
            tag = conf.stem
            uname = f"{prefix}-{tag}.service"
            body = f"""[Unit]
Description=uxplocal {root.name} {tag}
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/xray run -config {conf}
Restart=on-failure
RestartSec=2
StandardOutput=append:{root}/log/{tag}.log
StandardError=append:{root}/log/{tag}.log

[Install]
WantedBy=default.target
"""
            (unit_dir / uname).write_text(body, encoding="utf-8")
            started.append(uname)

    if env.get("UXP_ROUTER_ENABLE", "1") not in ("0", "false", "no"):
        from uxp.tiers import router_backends, router_port as tier_router_port

        router_port = env.get("UXP_ROUTER_PORT") or str(tier_router_port(port_base))
        # locate proxy_router.py
        from uxp.util.paths import find_repo_root

        pr = find_repo_root() / "subprojects" / "proxy-router" / "proxy_router.py"
        if pr.is_file():
            backends = router_backends(port_base)
            uname = f"{prefix}-router.service"
            log_dir = root / "log" / "proxy-router"
            log_dir.mkdir(parents=True, exist_ok=True)
            body = f"""[Unit]
Description=uxplocal {root.name} proxy-router
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 {pr} --listen 0.0.0.0:{router_port} --backends {backends} --log-dir {log_dir}
Restart=on-failure
RestartSec=2
StandardOutput=append:{root}/log/proxy-router-main.log
StandardError=append:{root}/log/proxy-router-main.log

[Install]
WantedBy=default.target
"""
            (unit_dir / uname).write_text(body, encoding="utf-8")
            started.append(uname)

    _systemctl("daemon-reload", user=True)
    for u in started:
        _systemctl("enable", "--now", u, user=True)
    return started


def up(root: Path | str) -> int:
    root = Path(root)
    parsed = _parse_name(root.name)
    if not parsed:
        print(f"not an instance: {root}", file=sys.stderr)
        return 1
    role, _ = parsed
    (root / "log").mkdir(parents=True, exist_ok=True)
    try:
        if role == Role.SERV:
            _write_serv_units(root)
            # nftconf
            nft = root / "conf" / "nftconf.conf"
            if nft.is_file() and shutil.which("nftconf"):
                # Prefer passwordless sudo; otherwise skip (user systemd still starts proxies)
                rc = subprocess.call(["sudo", "-n", "nftconf", "load", str(nft)])
                if rc != 0:
                    print("warn: nftconf load skipped (sudo unavailable)", file=sys.stderr)
        else:
            _write_local_units(root)
    except Exception as e:
        print(f"bare up failed: {e}", file=sys.stderr)
        return 1
    return 0


def down(root: Path | str) -> int:
    root = Path(root)
    prefix = _unit_prefix(root)
    unit_dir = Path.home() / ".config/systemd/user"
    rc = 0
    if unit_dir.is_dir():
        for u in sorted(unit_dir.glob(f"{prefix}-*.service")):
            _systemctl("disable", "--now", u.name, user=True)
            try:
                u.unlink()
            except OSError:
                rc = 1
        _systemctl("daemon-reload", user=True)
    return rc


def status(root: Path | str) -> str:
    root = Path(root)
    prefix = _unit_prefix(root)
    cp = subprocess.run(
        ["systemctl", "--user", "--no-pager", "--legend=false", "status", f"{prefix}-*"],
        capture_output=True,
        text=True,
    )
    return (cp.stdout or "") + (cp.stderr or "")


def logs(root: Path | str, *, follow: bool = False, lines: int = 200) -> int:
    root = Path(root)
    prefix = _unit_prefix(root)
    cmd = ["journalctl", "--user", "-u", f"{prefix}-*", f"-n{lines}", "--no-pager"]
    if follow:
        cmd.append("-f")
    return subprocess.call(cmd)


def main(argv: list[str] | None = None) -> int:
    argv = list(argv or sys.argv[1:])
    if len(argv) < 2:
        print("usage: python -m uxp.lifecycle.bare up|down|status|logs DIR", file=sys.stderr)
        return 2
    cmd, path = argv[0], argv[1]
    if cmd == "up":
        return up(path)
    if cmd == "down":
        return down(path)
    if cmd == "status":
        print(status(path))
        return 0
    if cmd == "logs":
        return logs(path, follow=True)
    print(f"unknown: {cmd}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
