"""Deploy uxplocal.* to a Windows host using runtime/win32 (MODE=win32)."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from uxp import INSTANCE_ROOT_DEFAULT, LOCAL_PREFIX
from uxp.deploy.ssh import SSHTarget, run_ssh, scp_to, scp_tree
from uxp.lifecycle.ops import prepare
from uxp.util.envfile import write_env
from uxp.util.paths import find_repo_root

DEFAULT_WIN_INSTANCE_ROOT = "C:/home/instance"
DEFAULT_RUNTIME = "C:/Program Files/uxptools/runtime/win32"
DEFAULT_UXP_PKG = "C:/Program Files/uxptools"


def ensure_runtime_win32(prefix: Path | None = None) -> Path:
    """Build repo runtime/win32/ if missing required bins."""
    repo = find_repo_root()
    prefix = Path(prefix or (repo / "runtime" / "win32"))
    need = ["xray.exe", "sslocal.exe", "v2ray-plugin.exe"]
    missing = [n for n in need if not (prefix / "bin" / n).is_file()]
    lib_need = [
        prefix / "lib" / "proxy-router" / "proxy_router.py",
        prefix / "lib" / "split-proxy" / "split_proxy.py",
        prefix / "lib" / "split-dns" / "split_dns.py",
        prefix / "lib" / "split-data" / "gfw-domains.txt",
    ]
    missing_lib = [str(p.relative_to(prefix)) for p in lib_need if not p.is_file()]
    if missing or missing_lib:
        print(
            f"building runtime/win32 → {prefix} "
            f"(missing: {missing or missing_lib})"
        )
        rc = subprocess.call(
            ["make", "-C", str(repo / "port" / "win32"), "install", f"PREFIX={prefix}"],
            env={
                **os.environ,
                "http_proxy": os.environ.get("http_proxy", "http://localhost:8118"),
                "https_proxy": os.environ.get(
                    "https_proxy", os.environ.get("http_proxy", "http://localhost:8118")
                ),
            },
        )
        if rc != 0:
            raise RuntimeError(f"port/win32 install failed rc={rc}")
    return prefix.resolve()


# Back-compat alias
ensure_win32ports = ensure_runtime_win32


def _list_local_instances(local_root: Path, suffix: str | None) -> list[Path]:
    if suffix is not None:
        name = suffix if str(suffix).startswith(LOCAL_PREFIX) else f"{LOCAL_PREFIX}{suffix}"
        p = local_root / name
        if not p.is_dir():
            raise FileNotFoundError(p)
        return [p]
    return sorted(local_root.glob(f"{LOCAL_PREFIX}*"), key=lambda p: p.name)


def deploy_local_win32(
    target: SSHTarget,
    *,
    suffix: str | None = None,
    local_root: Path | str | None = None,
    remote_root: str = DEFAULT_WIN_INSTANCE_ROOT,
    remote_win32ports: str = DEFAULT_RUNTIME,
    remote_uxp: str = DEFAULT_UXP_PKG,
    push_ports: bool = True,
) -> list[str]:
    """Push runtime/win32 + uxplocal.* and start MODE=win32 on the Windows host."""
    local_root = Path(local_root or INSTANCE_ROOT_DEFAULT)
    repo = find_repo_root()
    ports = ensure_runtime_win32(repo / "runtime" / "win32")
    instances = _list_local_instances(local_root, suffix)
    if not instances:
        raise RuntimeError(f"no {LOCAL_PREFIX}* under {local_root}")

    remote_root = remote_root.replace("\\", "/").rstrip("/")
    remote_runtime = remote_win32ports.replace("\\", "/").rstrip("/")
    remote_uxp = remote_uxp.replace("\\", "/").rstrip("/")

    def _mkdirs(*paths: str) -> None:
        joined = ",".join(f"'{p}'" for p in paths)
        cp = run_ssh(
            target,
            "powershell -NoProfile -Command "
            + '"'
            + f"New-Item -ItemType Directory -Force -Path {joined} | Out-Null"
            + '"',
        )
        if cp.returncode != 0:
            raise RuntimeError(f"remote mkdir failed: {cp.stderr or cp.stdout}")

    _mkdirs(
        remote_root,
        remote_runtime,
        f"{remote_runtime}/bin",
        f"{remote_runtime}/lib",
        f"{remote_uxp}/make",
        remote_uxp,
    )

    if push_ports:
        # Dev/upgrade path: same tree as setup.msi → Program Files\uxptools
        print(f"→ runtime/win32 {ports} → {remote_runtime}")
        rc = scp_tree(target, ports / "bin", f"{remote_runtime}/bin")
        if rc != 0:
            raise RuntimeError(f"scp runtime/win32/bin failed rc={rc}")
        rc = scp_tree(target, ports / "lib", f"{remote_runtime}/lib")
        if rc != 0:
            raise RuntimeError(f"scp runtime/win32/lib failed rc={rc}")
        make_exe = ports / "make" / "make.exe"
        if make_exe.is_file():
            _mkdirs(f"{remote_uxp}/make")
            scp_to(target, make_exe, f"{remote_uxp}/make/make.exe")
            # System32\make.exe (canonical PATH — same as setup.msi)
            print("→ make.exe → C:/Windows/System32/make.exe")
            run_ssh(
                target,
                "powershell -NoProfile -ExecutionPolicy Bypass -Command "
                + '"'
                + f"Copy-Item -LiteralPath '{remote_uxp}/make/make.exe' "
                + "-Destination ($env:WINDIR + '\\System32\\make.exe') -Force"
                + '"',
            )

        rt_bin = f"{remote_runtime}/bin".replace("/", "\\")
        rt_ps = remote_runtime.replace("/", "\\")
        uxp_ps = remote_uxp.replace("/", "\\")
        path_script = f"{remote_uxp}/install-scripts/path-append.ps1".replace("/", "\\")
        cp = run_ssh(
            target,
            "powershell -NoProfile -ExecutionPolicy Bypass -Command "
            + '"'
            + f"[Environment]::SetEnvironmentVariable('UXP_RUNTIME','{rt_ps}','Machine'); "
            + f"[Environment]::SetEnvironmentVariable('UXP_REPO','{uxp_ps}','Machine'); "
            + f"[Environment]::SetEnvironmentVariable('WIN32PORTS','{rt_ps}','Machine'); "
            + f"if (Test-Path -LiteralPath '{path_script}') {{ & '{path_script}' -Paths @('{rt_bin}') -Scope Machine }}"
            + '"',
        )
        if cp.returncode != 0:
            print(f"warn: PATH/UXP_RUNTIME update failed: {cp.stderr or cp.stdout}")
        else:
            print(cp.stdout or "PATH/UXP_RUNTIME updated")

    # Shared supervisor helpers always (lightweight; same as setup.msi {app}\win32)
    win32_helpers = repo / "port" / "win32"
    print(f"→ shared win32 helpers → {remote_uxp}/win32")
    _mkdirs(f"{remote_uxp}/win32", f"{remote_uxp}/install-scripts")
    with tempfile.TemporaryDirectory(prefix="uxp-win32-helpers-") as td:
        td_path = Path(td)
        for name in (
            "supervisor.ps1",
            "install-service.ps1",
            "remove-service.ps1",
            "up.ps1",
            "down.ps1",
            "status.ps1",
        ):
            src = win32_helpers / name
            if src.is_file():
                shutil.copy2(src, td_path / name)
        scp_tree(target, td_path, f"{remote_uxp}/win32")
    scripts = win32_helpers / "packages"
    for n in ("path-append.ps1", "install-payload.ps1"):
        if (scripts / n).is_file():
            scp_to(target, scripts / n, f"{remote_uxp}/install-scripts/{n}")

    print(f"→ uxp package → {remote_uxp}/uxp")
    _mkdirs(f"{remote_uxp}/uxp")
    rc = scp_tree(target, repo / "uxp", f"{remote_uxp}/uxp")
    if rc != 0:
        raise RuntimeError(f"scp uxp package failed rc={rc}")

    deployed: list[str] = []
    supervisor = f"{remote_uxp}/win32/supervisor.ps1".replace("/", "\\")
    for inst_path in instances:
        name = inst_path.name
        print(f"→ prepare {name}")
        prepare(inst_path)

        with tempfile.TemporaryDirectory(prefix=f"uxp-win32-{name}-") as td:
            staged = Path(td) / name
            shutil.copytree(
                inst_path,
                staged,
                ignore=shutil.ignore_patterns(
                    "log", ".run", "__pycache__", "*.pyc", "win32"
                ),
            )
            write_env(
                staged / ".env",
                {
                    "MODE": "win32",
                    "UXP_TOOLS": remote_uxp,
                    "UXP_RUNTIME": remote_runtime,
                    "WIN32PORTS": remote_runtime,
                    "REPO": "",
                    "IMAGE": "",
                },
                keep_existing=True,
            )
            # Refresh Makefile from template (Program Files win32 paths)
            tmpl_mk = repo / "template" / "uxplocal" / "Makefile"
            if tmpl_mk.is_file():
                shutil.copy2(tmpl_mk, staged / "Makefile")

            remote_inst = f"{remote_root}/{name}"
            print(f"→ scp {name} → {remote_inst}")
            _mkdirs(remote_inst)
            # Drop obsolete per-instance win32/ (helpers are under Program Files)
            run_ssh(
                target,
                "powershell -NoProfile -Command "
                + '"'
                + f"Remove-Item -LiteralPath '{remote_inst}/win32' -Recurse -Force -ErrorAction SilentlyContinue"
                + '"',
            )
            rc = scp_tree(target, staged, remote_inst)
            if rc != 0:
                raise RuntimeError(f"scp {name} failed rc={rc}")

        print(f"→ up {name}")
        root_win = remote_inst.replace("/", "\\")
        cp = run_ssh(
            target,
            "powershell -NoProfile -ExecutionPolicy Bypass -Command "
            + '"'
            + f"& '{supervisor}' -Action up -Root '{root_win}'"
            + '"',
        )
        if cp.returncode != 0:
            print(cp.stdout or "")
            print(cp.stderr or "", flush=True)
            raise RuntimeError(f"remote up failed for {name} rc={cp.returncode}")
        print(cp.stdout or "")
        deployed.append(name)

    # Electron console → Program Files\uxptools\uxp-web\ (unpacked)
    try:
        from uxp.deploy.web_win32 import (
            deploy_web_win32,
            find_portable_exe,
            find_unpacked_dir,
        )

        if find_unpacked_dir(repo) or find_portable_exe(repo):
            print("→ uxp-web/ → Program Files\\uxptools\\uxp-web")
            deploy_web_win32(
                target,
                remote_uxp=remote_uxp,
                instance_root=local_root,
                build=False,
            )
    except Exception as e:
        print(f"warn: uxp-web deploy skipped: {e}")

    return deployed


def list_remote_local(target: SSHTarget, *, root: str = DEFAULT_WIN_INSTANCE_ROOT) -> list[str]:
    root = root.replace("\\", "/")
    cp = run_ssh(
        target,
        "powershell -NoProfile -Command "
        + '"'
        + f"Get-ChildItem -Directory '{root}' -Filter 'uxplocal.*' -ErrorAction SilentlyContinue "
        + "| ForEach-Object { $_.Name }"
        + '"',
    )
    return [ln.strip() for ln in (cp.stdout or "").splitlines() if ln.strip()]
