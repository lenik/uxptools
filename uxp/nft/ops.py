"""Invoke system nftconf on an instance conf."""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from uxp.nft.generate import write_nftconf


def _conf(inst_dir: Path) -> Path:
    p = inst_dir / "conf" / "nftconf.conf"
    if not p.is_file():
        write_nftconf(inst_dir)
    return p


def load(inst_dir: Path | str, *, force: bool = False, remote_cmd: list[str] | None = None) -> int:
    inst_dir = Path(inst_dir)
    conf = _conf(inst_dir)
    if remote_cmd:
        # remote_cmd is like ["ssh", "host", "sudo", "nftconf", "load", path]
        cmd = list(remote_cmd)
        return subprocess.call(cmd)
    if not shutil.which("nftconf"):
        print("nftconf not installed")
        return 1
    cmd = ["sudo", "nftconf", "load", str(conf)]
    if force:
        cmd.append("-f")
    return subprocess.call(cmd)


def check(inst_dir: Path | str) -> str:
    inst_dir = Path(inst_dir)
    conf = _conf(inst_dir)
    if not shutil.which("nftconf"):
        return "nftconf not installed"
    cp = subprocess.run(["nftconf", "check", str(conf)], capture_output=True, text=True)
    return (cp.stdout or "") + (cp.stderr or "")


def show_status(inst_dir: Path | str) -> str:
    inst_dir = Path(inst_dir)
    conf = _conf(inst_dir)
    if not shutil.which("nftconf"):
        return "nftconf not installed"
    cp = subprocess.run(["nftconf", "show", str(conf)], capture_output=True, text=True)
    return (cp.stdout or "") + (cp.stderr or "")
