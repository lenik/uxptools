"""Unified lifecycle: prepare/up/down/restart/status/logs via make or Python."""
from __future__ import annotations

import subprocess
from pathlib import Path

from uxp.core.instance import Instance, Role
from uxp.lifecycle.render import render_uxplocal, render_uxpserv
from uxp.util.envfile import load_env
from uxp.util.paths import find_repo_root


def _inst(obj: Instance | Path | str) -> Instance:
    if isinstance(obj, Instance):
        return obj
    path = Path(obj).resolve()
    from uxp.core.instance import _parse_name

    parsed = _parse_name(path.name)
    if not parsed:
        raise ValueError(f"not an instance path: {path}")
    role, suffix = parsed
    inst = Instance(path=path, role=role, suffix=suffix)
    inst.reload()
    return inst


def prepare(obj: Instance | Path | str) -> None:
    inst = _inst(obj)
    (inst.path / "log").mkdir(parents=True, exist_ok=True)
    if inst.role == Role.LOCAL:
        (inst.path / "log" / "proxy-router").mkdir(parents=True, exist_ok=True)
        render_uxplocal(inst.path)
    else:
        render_uxpserv(inst.path)
        # ensure nftconf present
        nft = inst.path / "conf" / "nftconf.conf"
        if not nft.is_file():
            from uxp.nft.generate import write_nftconf

            write_nftconf(inst.path)


def _make(inst: Instance, target: str, *, capture: bool = False) -> subprocess.CompletedProcess:
    env = os_environ_with_repo(inst)
    return subprocess.run(
        ["make", "-C", str(inst.path), target],
        check=False,
        capture_output=capture,
        text=True,
        env=env,
    )


def os_environ_with_repo(inst: Instance) -> dict:
    import os

    env = os.environ.copy()
    repo = load_env(inst.path / ".env").get("REPO") or str(find_repo_root())
    env["REPO"] = repo
    env["UXP_REPO"] = repo
    return env


def up(obj: Instance | Path | str) -> int:
    inst = _inst(obj)
    prepare(inst)
    if inst.mode == "win32":
        from uxp.lifecycle import win32

        return win32.up(inst.path)
    if inst.mode == "bare":
        from uxp.lifecycle import bare

        return bare.up(inst.path)
    return _make(inst, "up").returncode


def down(obj: Instance | Path | str) -> int:
    inst = _inst(obj)
    if inst.mode == "win32":
        from uxp.lifecycle import win32

        return win32.down(inst.path)
    if inst.mode == "bare":
        from uxp.lifecycle import bare

        return bare.down(inst.path)
    return _make(inst, "down").returncode


def restart(obj: Instance | Path | str) -> int:
    down(obj)
    return up(obj)


def status(obj: Instance | Path | str) -> str:
    inst = _inst(obj)
    if inst.mode == "win32":
        from uxp.lifecycle import win32

        return win32.status(inst.path)
    if inst.mode == "bare":
        from uxp.lifecycle import bare

        return bare.status(inst.path)
    cp = _make(inst, "status", capture=True)
    return (cp.stdout or "") + (cp.stderr or "")


def logs(obj: Instance | Path | str, *, follow: bool = False, lines: int = 200) -> int:
    inst = _inst(obj)
    if inst.mode == "win32":
        from uxp.lifecycle import win32

        return win32.logs(inst.path, follow=follow, lines=lines)
    if inst.mode == "bare":
        from uxp.lifecycle import bare

        return bare.logs(inst.path, follow=follow, lines=lines)
    # make logs is follow-only; use docker compose directly for non-follow
    env = load_env(inst.path / ".env")
    mode_net = env.get("NETWORK_MODE", "host")
    compose = inst.path / ("docker-compose.bridge.yml" if mode_net == "bridge" else "docker-compose.yml")
    cmd = [
        "docker",
        "compose",
        "--project-directory",
        str(inst.path),
        "-f",
        str(compose),
        "logs",
        f"--tail={lines}",
    ]
    if follow:
        cmd.append("-f")
    return subprocess.call(cmd, env=os_environ_with_repo(inst))


def install_service(obj: Instance | Path | str) -> dict:
    from uxp.lifecycle.service import install_service as _install

    return _install(_inst(obj))


def remove_service(obj: Instance | Path | str, *, keep_running: bool = False) -> dict:
    from uxp.lifecycle.service import remove_service as _remove

    return _remove(_inst(obj), keep_running=keep_running)


def service_state(obj: Instance | Path | str) -> dict:
    from uxp.lifecycle.service import service_state as _state

    return _state(_inst(obj))
