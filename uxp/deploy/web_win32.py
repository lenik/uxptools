"""Deploy Electron portable uxp-web.exe into Program Files\\uxptools (Windows)."""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from uxp.deploy.ssh import SSHTarget, run_ssh, scp_to
from uxp.util.paths import find_repo_root

DEFAULT_UXP_PKG = "C:/Program Files/uxptools"
EXE_NAME = "uxp-web.exe"
# Local staging (Linux build host) — still under /home/instance for artifact drop
SETUP_DIR_NAME = "uxpsetup.1"


def local_setup_dir(root: Path | str | None = None) -> Path:
    root = Path(root or "/home/instance")
    return root / SETUP_DIR_NAME


def ensure_local_setup_dir(root: Path | str | None = None) -> Path:
    """Stage dir on the build host with a Windows-oriented .env for the portable exe."""
    d = local_setup_dir(root)
    d.mkdir(parents=True, exist_ok=True)
    env = d / ".env"
    if not env.is_file():
        env.write_text(
            "\n".join(
                [
                    "# uxp-web portable (Electron) — installed under Program Files\\uxptools",
                    "UXP_INSTANCE_ROOT=C:/home/instance",
                    "UXP_REPO=C:/Program Files/uxptools",
                    "UXP_RUNTIME=C:/Program Files/uxptools/runtime/win32",
                    "UXP_PYTHON=python",
                    "UXP_BACKEND_PORT=2499",
                    "",
                ]
            ),
            encoding="utf-8",
        )
    return d


def find_portable_exe(repo: Path | None = None) -> Path | None:
    repo = repo or find_repo_root()
    candidates = [
        repo / "web" / "release" / EXE_NAME,
        local_setup_dir() / EXE_NAME,
    ]
    release = repo / "web" / "release"
    if release.is_dir():
        for p in sorted(release.glob("*.exe")):
            candidates.insert(0, p)
    for c in candidates:
        if c.is_file() and c.stat().st_size > 1_000_000:
            return c
    return None


def build_portable_win(*, repo: Path | None = None) -> Path:
    """Run pnpm dist:win in web/; return path to uxp-web.exe."""
    repo = repo or find_repo_root()
    web = repo / "web"
    env = {
        **os.environ,
        "http_proxy": os.environ.get("http_proxy", "http://localhost:8118"),
        "https_proxy": os.environ.get(
            "https_proxy", os.environ.get("http_proxy", "http://localhost:8118")
        ),
        "HTTP_PROXY": os.environ.get("HTTP_PROXY", "http://localhost:8118"),
        "HTTPS_PROXY": os.environ.get("HTTPS_PROXY", "http://localhost:8118"),
        "ELECTRON_GET_USE_PROXY": "1",
        "CSC_IDENTITY_AUTO_DISCOVERY": "false",
    }
    rc = subprocess.call(["pnpm", "dist:win"], cwd=str(web), env=env)
    if rc != 0:
        raise RuntimeError(f"pnpm dist:win failed rc={rc}")
    exe = find_portable_exe(repo)
    if not exe:
        raise RuntimeError("uxp-web.exe not found under web/release after dist:win")
    return exe


def stage_local_artifact(exe: Path | None = None, *, instance_root: Path | str | None = None) -> Path:
    """Copy portable exe into /home/instance/uxpsetup.1/ for packaging / scp source."""
    d = ensure_local_setup_dir(instance_root)
    exe = exe or find_portable_exe()
    if not exe:
        raise FileNotFoundError("no uxp-web.exe — run: cd web && pnpm dist:win")
    dest = d / EXE_NAME
    shutil.copy2(exe, dest)
    print(f"→ staged {dest} ({dest.stat().st_size} bytes)")
    return dest


def deploy_web_win32(
    target: SSHTarget,
    *,
    remote_uxp: str = DEFAULT_UXP_PKG,
    instance_root: Path | str | None = None,
    build: bool = False,
    **_ignored,
) -> str:
    """Push uxp-web.exe + .env into Program Files\\uxptools on the Windows host."""
    repo = find_repo_root()
    if build or not find_portable_exe(repo):
        print("→ building web portable (pnpm dist:win)")
        build_portable_win(repo=repo)
    local_exe = stage_local_artifact(instance_root=instance_root)
    remote_uxp = remote_uxp.replace("\\", "/").rstrip("/")

    run_ssh(
        target,
        "powershell -NoProfile -Command "
        + '"'
        + f"New-Item -ItemType Directory -Force -Path '{remote_uxp}' | Out-Null"
        + '"',
    )
    print(f"→ scp {local_exe.name} → {remote_uxp}/")
    rc = scp_to(target, local_exe, f"{remote_uxp}/{EXE_NAME}")
    if rc != 0:
        raise RuntimeError(f"scp {EXE_NAME} failed rc={rc}")
    env_file = local_exe.parent / ".env"
    if env_file.is_file():
        rc = scp_to(target, env_file, f"{remote_uxp}/.env")
        if rc != 0:
            print(f"warn: scp .env failed rc={rc}")
    print(f"deployed {remote_uxp}/{EXE_NAME}")
    return f"{remote_uxp}/{EXE_NAME}"
