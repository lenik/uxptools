"""Uninstall remote/local uxpserv (docker or bare)."""
from __future__ import annotations

import shlex
from pathlib import Path

from uxp import INSTANCE_ROOT_DEFAULT, SERV_PREFIX
from uxp.deploy.ssh import SSHTarget, run_ssh
from uxp.util.envfile import load_env


def uninstall_serv(
    *,
    name: str = "uxpserv.1",
    mode: str | None = None,
    root: Path | str | None = None,
    target: SSHTarget | None = None,
    remote_root: str = INSTANCE_ROOT_DEFAULT,
    remove_files: bool = True,
    unload_nft: bool = True,
) -> None:
    """Stop serv instance; optional nft unload + directory removal.

    If ``target`` is set, operate on the remote host; else local ``root``.
    """
    if name.startswith(SERV_PREFIX):
        pass
    elif name.startswith("uxpserv"):
        name = name  # already
    else:
        name = f"{SERV_PREFIX}{name.lstrip('.')}"

    if target is not None:
        _uninstall_remote(
            target,
            name=name,
            mode=mode,
            remote_root=remote_root,
            remove_files=remove_files,
            unload_nft=unload_nft,
        )
        return

    root = Path(root or INSTANCE_ROOT_DEFAULT)
    path = root / name
    if not path.is_dir():
        raise FileNotFoundError(path)
    env = load_env(path / ".env")
    m = (mode or env.get("MODE") or "docker").lower()
    _uninstall_local(path, mode=m, remove_files=remove_files, unload_nft=unload_nft)


def _uninstall_local(path: Path, *, mode: str, remove_files: bool, unload_nft: bool) -> None:
    from uxp.lifecycle import ops

    if unload_nft and (path / "conf" / "nftconf.conf").is_file():
        import shutil
        import subprocess

        if shutil.which("nftconf"):
            subprocess.call(["sudo", "nftconf", "unload", str(path / "conf" / "nftconf.conf")])

    ops.down(path)

    if remove_files:
        import shutil

        shutil.rmtree(path)
        print(f"removed {path}")


def _uninstall_remote(
    target: SSHTarget,
    *,
    name: str,
    mode: str | None,
    remote_root: str,
    remove_files: bool,
    unload_nft: bool,
) -> None:
    remote_path = f"{remote_root.rstrip('/')}/{name}"
    # detect mode from remote .env if needed
    if mode is None:
        cp = run_ssh(target, f"grep '^MODE=' {shlex.quote(remote_path)}/.env 2>/dev/null || true")
        line = (cp.stdout or "").strip()
        mode = line.split("=", 1)[1].strip() if "=" in line else "bare"
    mode = mode.lower()

    parts = [
        f"test -d {shlex.quote(remote_path)}",
        f"cd {shlex.quote(remote_path)}",
    ]
    if unload_nft:
        parts.append(
            "if [[ -f conf/nftconf.conf ]] && command -v nftconf >/dev/null; then "
            "sudo nftconf unload conf/nftconf.conf || true; fi"
        )
    parts.append("make down || true")
    if remove_files:
        parts.append(f"cd {shlex.quote(remote_root)} && rm -rf {shlex.quote(name)}")
    script = " && ".join(parts[:-1]) + (" && " + parts[-1] if remove_files else "")
    # clearer script
    script = f"""
set -e
RP={shlex.quote(remote_path)}
if [[ ! -d "$RP" ]]; then echo "missing $RP"; exit 1; fi
cd "$RP"
if [[ -f conf/nftconf.conf ]] && command -v nftconf >/dev/null; then
  sudo nftconf unload conf/nftconf.conf || true
fi
make down || true
"""
    if remove_files:
        script += f'cd {shlex.quote(remote_root)} && rm -rf {shlex.quote(name)} && echo removed {name}\n'
    else:
        script += f'echo "stopped {name} (files kept)"\n'

    cp = run_ssh(target, script)
    print((cp.stdout or "") + (cp.stderr or ""))
    if cp.returncode != 0:
        raise RuntimeError(f"uninstall failed rc={cp.returncode}")
