"""Diagnose uxpserv (local or via SSH) for uxpdiag."""
from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

from uxp.core.instance import Instance
from uxp.deploy.ssh import SSHTarget, run_ssh
from uxp.lifecycle import ops
from uxp.nft import ops as nft_ops


def collect_serv_status(inst: Instance) -> dict[str, Any]:
    inst.reload()
    info: dict[str, Any] = {
        "name": inst.name,
        "path": str(inst.path),
        "mode": inst.mode,
        "ports": [],
        "service": "",
        "nft": "",
        "processes": "",
        "connections": "",
    }
    try:
        info["service"] = ops.status(inst)
    except Exception as e:
        info["service"] = str(e)

    for port in inst.serv_ports():
        listening = _ss_has_port(port)
        info["ports"].append({"port": port, "listening": listening})

    try:
        info["nft"] = nft_ops.show_status(inst.path)
    except Exception as e:
        info["nft"] = str(e)

    info["processes"] = _run_capture(["bash", "-lc", "ps aux | grep -E 'ss-server|xray' | grep -v grep || true"])
    info["connections"] = _run_capture(
        [
            "bash",
            "-lc",
            "ss -tn sport = :10527 or sport = :11054 or sport = :11581 or sport = :12108 or sport = :12635 "
            "or sport = :13162 or sport = :13689 or sport = :14216 or sport = :14743 or sport = :15270 "
            "2>/dev/null | head -80",
        ]
    )
    return info


def collect_remote_serv_status(target: SSHTarget, remote_path: str) -> dict[str, Any]:
    script = f"""
set -e
cd {remote_path}
echo '=== META ==='
basename "$PWD"
grep -E '^(MODE|UXP_SITE|CONTAINER_NAME)=' .env 2>/dev/null || true
echo '=== STATUS ==='
make status 2>&1 || true
echo '=== LISTEN ==='
ss -lntp 2>/dev/null | grep -E ':(10527|11054|11581|12108|12635|13162|13689|14216|14743|15270)\\b' || true
echo '=== CONNS ==='
ss -ntp state established 2>/dev/null | grep -E ':(10527|11054|11581|12108|12635|13162|13689|14216|14743|15270)\\b' || true
echo '=== PROCESSES ==='
ps aux | grep -E 'ss-server|xray|uxpserv' | grep -v grep || true
echo '=== NFT ==='
if command -v nftconf >/dev/null && [[ -f conf/nftconf.conf ]]; then nftconf show conf/nftconf.conf; fi
echo '=== LOGS TAIL ==='
ls -la log 2>/dev/null | head
tail -n 5 log/*.log 2>/dev/null | head -80 || true
"""
    cp = run_ssh(target, script)
    return {
        "remote": target.host,
        "path": remote_path,
        "rc": cp.returncode,
        "output": (cp.stdout or "") + (cp.stderr or ""),
    }


def _ss_has_port(port: int) -> bool:
    cp = subprocess.run(
        ["bash", "-lc", f"ss -lnt | grep -E ':{port}\\b'"],
        capture_output=True,
        text=True,
    )
    return cp.returncode == 0


def _run_capture(cmd: list[str]) -> str:
    cp = subprocess.run(cmd, capture_output=True, text=True)
    return (cp.stdout or "") + (cp.stderr or "")
