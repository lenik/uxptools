"""Deploy unpacked Electron uxp-web into Program Files\\uxptools\\uxp-web (Windows)."""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from uxp.deploy.ssh import SSHTarget, run_ssh, scp_tree, scp_to
from uxp.util.paths import find_repo_root

DEFAULT_UXP_PKG = "C:/Program Files/uxptools"
WEB_DIR_NAME = "uxp-web"
EXE_NAME = "uxp-web.exe"
# Local staging (Linux build host) — still under /home/instance for artifact drop
SETUP_DIR_NAME = "uxpsetup.1"


def local_setup_dir(root: Path | str | None = None) -> Path:
    root = Path(root or "/home/instance")
    return root / SETUP_DIR_NAME


def ensure_local_setup_dir(root: Path | str | None = None) -> Path:
    """Stage dir on the build host with a Windows-oriented .env for uxp-web."""
    d = local_setup_dir(root)
    d.mkdir(parents=True, exist_ok=True)
    env = d / ".env"
    if not env.is_file():
        env.write_text(
            "\n".join(
                [
                    "# uxp-web (Electron unpacked) — under Program Files\\uxptools",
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


def find_unpacked_dir(repo: Path | None = None) -> Path | None:
    """Prefer electron-builder win-unpacked / staged uxp-web/ directory."""
    repo = repo or find_repo_root()
    candidates = [
        repo / "web" / "release" / "win-unpacked",
        local_setup_dir() / WEB_DIR_NAME,
        repo / "web" / "release" / "linux-unpacked",  # never deploy to Windows
    ]
    for c in candidates[:2]:
        if c.is_dir() and (c / EXE_NAME).is_file():
            return c
    return None


def find_portable_exe(repo: Path | None = None) -> Path | None:
    """Legacy single-file portable (slow start) — fallback only."""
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


def build_win_unpacked(*, repo: Path | None = None) -> Path:
    """Run pnpm dist:win (dir target) in web/; return win-unpacked path."""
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
    d = find_unpacked_dir(repo)
    if not d:
        raise RuntimeError("win-unpacked not found under web/release after dist:win")
    return d


def stage_local_artifact(
    src: Path | None = None, *, instance_root: Path | str | None = None
) -> Path:
    """Copy unpacked tree into /home/instance/uxpsetup.1/uxp-web/ for packaging / scp."""
    d = ensure_local_setup_dir(instance_root)
    src = src or find_unpacked_dir()
    dest = d / WEB_DIR_NAME
    if src and src.is_dir() and (src / EXE_NAME).is_file():
        if dest.exists():
            shutil.rmtree(dest)
        shutil.copytree(src, dest)
        print(f"→ staged {dest} (unpacked)")
        return dest
    # Legacy: wrap portable exe in a folder
    exe = find_portable_exe()
    if not exe:
        raise FileNotFoundError(
            "no win-unpacked or uxp-web.exe — run: cd web && pnpm dist:win"
        )
    dest.mkdir(parents=True, exist_ok=True)
    shutil.copy2(exe, dest / EXE_NAME)
    print(f"→ staged {dest / EXE_NAME} (legacy portable wrapped)")
    return dest


def deploy_web_win32(
    target: SSHTarget,
    *,
    remote_uxp: str = DEFAULT_UXP_PKG,
    instance_root: Path | str | None = None,
    build: bool = False,
    **_ignored,
) -> str:
    """Push unpacked uxp-web/ + .env into Program Files\\uxptools on the Windows host."""
    repo = find_repo_root()
    if build or not find_unpacked_dir(repo):
        if not find_portable_exe(repo):
            print("→ building web unpacked (pnpm dist:win)")
            build_win_unpacked(repo=repo)
        elif not find_unpacked_dir(repo):
            print("→ building web unpacked (pnpm dist:win)")
            build_win_unpacked(repo=repo)
    local_dir = stage_local_artifact(instance_root=instance_root)
    remote_uxp = remote_uxp.replace("\\", "/").rstrip("/")
    remote_web = f"{remote_uxp}/{WEB_DIR_NAME}"

    run_ssh(
        target,
        "powershell -NoProfile -Command "
        + '"'
        + f"New-Item -ItemType Directory -Force -Path '{remote_uxp}' | Out-Null; "
        + f"if (Test-Path '{remote_web}') {{ Remove-Item -LiteralPath '{remote_web}' -Recurse -Force }}; "
        + f"New-Item -ItemType Directory -Force -Path '{remote_web}' | Out-Null; "
        # Start Menu shortcut
        + "$p=[Environment]::GetFolderPath('CommonPrograms'); "
        + "$g=Join-Path $p 'uxptools'; New-Item -ItemType Directory -Force -Path $g | Out-Null; "
        + f"$exe=Join-Path '{remote_web}' 'uxp-web.exe'; "
        + "$w=New-Object -ComObject WScript.Shell; "
        + "$s=$w.CreateShortcut((Join-Path $g 'uxp-web.lnk')); "
        + "$s.TargetPath=$exe; $s.WorkingDirectory=(Split-Path $exe); "
        + "$s.Description='uxptools web console'; $s.IconLocation=$exe+',0'; $s.Save()"
        + '"',
    )
    print(f"→ scp tree {local_dir.name}/ → {remote_web}/")
    rc = scp_tree(target, local_dir, remote_web)
    if rc != 0:
        raise RuntimeError(f"scp {WEB_DIR_NAME}/ failed rc={rc}")
    env_file = local_dir.parent / ".env"
    if env_file.is_file():
        rc = scp_to(target, env_file, f"{remote_uxp}/.env")
        if rc != 0:
            print(f"warn: scp .env failed rc={rc}")
    # Remove legacy single-file if still present
    run_ssh(
        target,
        "powershell -NoProfile -Command "
        + '"'
        + f"Remove-Item -LiteralPath '{remote_uxp}/{EXE_NAME}' -Force -ErrorAction SilentlyContinue"
        + '"',
    )
    print(f"deployed {remote_web}/{EXE_NAME}")
    return f"{remote_web}/{EXE_NAME}"
