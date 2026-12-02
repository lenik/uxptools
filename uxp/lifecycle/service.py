"""OS persistence for uxplocal: Windows Services or systemd system units (per tier)."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

from uxp.core.instance import Instance
from uxp.util.envfile import load_env
from uxp.util.paths import find_repo_root


def service_prefix(inst: Instance) -> str:
    """Stable prefix: uxptools-uxplocal-1 (dots → dashes)."""
    return f"uxptools-{inst.name.replace('.', '-')}"


def task_name(inst: Instance) -> str:
    """Legacy Scheduled Task name (pre per-tier Windows Services)."""
    return f"uxptools-{inst.name}"


def systemd_unit(inst: Instance) -> str:
    """Legacy single compose unit name."""
    return f"uxp-{inst.name.replace('.', '-')}-compose.service"


def _win32_tools(inst: Instance) -> Path:
    env = load_env(inst.path / ".env")
    tools = env.get("UXP_TOOLS") or os.environ.get("UXP_TOOLS") or r"C:\Program Files\uxptools"
    return Path(tools) / "win32"


def service_state(inst: Instance) -> dict[str, Any]:
    """Return {state, name, kind, detail, services?} for OS service persistence.

    state: not_installed | stopped | running | failed | partial
    """
    if inst.mode == "win32" or sys.platform == "win32":
        return _state_win32(inst)
    if inst.mode in ("docker", "bare"):
        return _state_systemd(inst)
    return {
        "state": "not_installed",
        "name": None,
        "kind": None,
        "detail": f"no OS service helper for MODE={inst.mode}",
    }


def install_service(inst: Instance) -> dict[str, Any]:
    if inst.mode == "win32" or (sys.platform == "win32" and inst.mode in ("win32", None, "")):
        return _install_win32(inst)
    script = inst.path / "systemd" / "install.sh"
    if not script.is_file():
        repo = Path(find_repo_root())
        script = repo / "template" / "uxplocal" / "systemd" / "install.sh"
    if not script.is_file():
        return {"ok": False, "error": f"missing install script for {inst.name}"}
    cp = subprocess.run(
        ["bash", str(script)],
        cwd=str(inst.path),
        capture_output=True,
        text=True,
        check=False,
    )
    return {
        "ok": cp.returncode == 0,
        "code": cp.returncode,
        "out": (cp.stdout or "").strip(),
        "err": (cp.stderr or "").strip(),
        "service": service_state(inst),
    }


def remove_service(inst: Instance, *, keep_running: bool = False) -> dict[str, Any]:
    if inst.mode == "win32" or (sys.platform == "win32" and inst.mode in ("win32", None, "")):
        return _remove_win32(inst, keep_running=keep_running)
    script = inst.path / "systemd" / "remove.sh"
    if not script.is_file():
        repo = Path(find_repo_root())
        script = repo / "template" / "uxplocal" / "systemd" / "remove.sh"
    if not script.is_file():
        return {"ok": False, "error": f"missing remove script for {inst.name}"}
    cp = subprocess.run(
        ["bash", str(script)],
        cwd=str(inst.path),
        capture_output=True,
        text=True,
        check=False,
    )
    return {
        "ok": cp.returncode == 0,
        "code": cp.returncode,
        "out": (cp.stdout or "").strip(),
        "err": (cp.stderr or "").strip(),
        "service": service_state(inst),
    }


def _aggregate(services: list[dict[str, Any]], *, prefix: str, kind: str) -> dict[str, Any]:
    if not services:
        return {
            "state": "not_installed",
            "name": prefix,
            "kind": kind,
            "detail": "no services",
            "services": [],
            "count": 0,
            "running": 0,
        }
    running = sum(1 for s in services if s.get("state") == "running")
    failed = sum(1 for s in services if s.get("state") == "failed")
    stopped = sum(1 for s in services if s.get("state") == "stopped")
    n = len(services)
    if failed and running == 0:
        state = "failed"
    elif running == n:
        state = "running"
    elif running == 0:
        state = "stopped"
    else:
        state = "partial"
    return {
        "state": state,
        "name": prefix,
        "kind": kind,
        "detail": f"{running}/{n} running, {stopped} stopped, {failed} failed",
        "services": services,
        "count": n,
        "running": running,
    }


def _state_win32(inst: Instance) -> dict[str, Any]:
    prefix = service_prefix(inst)
    ps = f"""
$ErrorActionPreference = 'Continue'
$prefix = '{prefix}'
$svcs = @(Get-Service -Name ($prefix + '-*') -ErrorAction SilentlyContinue)
if (-not $svcs -or $svcs.Count -eq 0) {{
  # legacy single scheduled task?
  $t = Get-ScheduledTask -TaskName 'uxptools-{inst.name}' -ErrorAction SilentlyContinue
  if ($t) {{
    $info = Get-ScheduledTaskInfo -TaskName $t.TaskName
    $st = [string]$t.State
    $state = if ($st -eq 'Running') {{ 'running' }} else {{ 'running' }}
    $obj = [ordered]@{{
      state = $state
      name = $t.TaskName
      kind = 'scheduled_task'
      detail = 'legacy Scheduled Task (migrate via Install service)'
      services = @()
      count = 1
      running = 1
    }}
    $obj | ConvertTo-Json -Compress -Depth 5
    exit 0
  }}
  Write-Output '{{"state":"not_installed","name":"' + $prefix + '","kind":"windows_service","detail":"no services","services":[],"count":0,"running":0}}'
  exit 0
}}
$list = @()
$running = 0; $failed = 0; $stopped = 0
foreach ($s in ($svcs | Sort-Object Name)) {{
  $st = [string]$s.Status
  if ($st -eq 'Running') {{ $ws = 'running'; $running++ }}
  elseif ($st -eq 'Stopped') {{ $ws = 'stopped'; $stopped++ }}
  else {{ $ws = 'failed'; $failed++ }}
  $list += [ordered]@{{ name = $s.Name; display = $s.DisplayName; state = $ws; status = $st }}
}}
$n = $list.Count
if ($failed -gt 0 -and $running -eq 0) {{ $agg = 'failed' }}
elseif ($running -eq $n) {{ $agg = 'running' }}
elseif ($running -eq 0) {{ $agg = 'stopped' }}
else {{ $agg = 'partial' }}
$obj = [ordered]@{{
  state = $agg
  name = $prefix
  kind = 'windows_service'
  detail = ("$running/$n running, $stopped stopped, $failed failed")
  services = $list
  count = $n
  running = $running
}}
$obj | ConvertTo-Json -Compress -Depth 6
"""
    try:
        cp = subprocess.run(
            ["powershell.exe", "-NoProfile", "-Command", ps],
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
        raw = (cp.stdout or "").strip()
        if not raw:
            return {
                "state": "not_installed",
                "name": prefix,
                "kind": "windows_service",
                "detail": (cp.stderr or "empty").strip(),
                "services": [],
                "count": 0,
                "running": 0,
            }
        data = json.loads(raw)
        data.setdefault("kind", "windows_service")
        data.setdefault("name", prefix)
        return data
    except Exception as e:
        return {
            "state": "failed",
            "name": prefix,
            "kind": "windows_service",
            "detail": str(e),
            "services": [],
            "count": 0,
            "running": 0,
        }


def _install_win32(inst: Instance) -> dict[str, Any]:
    script = _win32_tools(inst) / "install-service.ps1"
    if not script.is_file():
        return {"ok": False, "error": f"missing {script}"}
    # Allow UAC: do not pass -NoElevate (one prompt for all tiers).
    cp = subprocess.run(
        [
            "powershell.exe",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(script),
            "-Root",
            str(inst.path),
        ],
        capture_output=True,
        text=True,
        check=False,
        timeout=300,
    )
    out = (cp.stdout or "").strip()
    err = (cp.stderr or "").strip()
    return {
        "ok": cp.returncode == 0,
        "code": cp.returncode,
        "out": out,
        "err": err or (None if cp.returncode == 0 else out or f"exit {cp.returncode}"),
        "service": service_state(inst),
    }


def _remove_win32(inst: Instance, *, keep_running: bool = False) -> dict[str, Any]:
    script = _win32_tools(inst) / "remove-service.ps1"
    if not script.is_file():
        return {"ok": False, "error": f"missing {script}"}
    args = [
        "powershell.exe",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        str(script),
        "-Root",
        str(inst.path),
    ]
    if keep_running:
        args.append("-KeepRunning")
    cp = subprocess.run(args, capture_output=True, text=True, check=False, timeout=180)
    return {
        "ok": cp.returncode == 0,
        "code": cp.returncode,
        "out": (cp.stdout or "").strip(),
        "err": (cp.stderr or "").strip(),
        "service": service_state(inst),
    }


def _state_systemd(inst: Instance) -> dict[str, Any]:
    prefix = service_prefix(inst)
    legacy = f"uxp-{inst.name.replace('.', '-')}"
    kind = "systemd_system"
    services: list[dict[str, Any]] = []
    try:
        # Prefer system units (new model)
        for pfx in (prefix, legacy):
            cp = subprocess.run(
                [
                    "systemctl",
                    "list-unit-files",
                    f"{pfx}-*.service",
                    "--no-legend",
                    "--no-pager",
                ],
                capture_output=True,
                text=True,
                check=False,
                timeout=15,
            )
            for ln in (cp.stdout or "").splitlines():
                parts = ln.split()
                if not parts:
                    continue
                unit = parts[0]
                if not unit.endswith(".service"):
                    continue
                active = subprocess.run(
                    ["systemctl", "is-active", unit],
                    capture_output=True,
                    text=True,
                    check=False,
                    timeout=5,
                )
                st = (active.stdout or "").strip()
                if st == "active":
                    ws = "running"
                elif st == "failed":
                    ws = "failed"
                else:
                    ws = "stopped"
                services.append({"name": unit, "state": ws, "status": st})

        # Fallback: user units (old bare / compose)
        if not services:
            cp = subprocess.run(
                [
                    "systemctl",
                    "--user",
                    "list-unit-files",
                    f"{legacy}-*.service",
                    "--no-legend",
                    "--no-pager",
                ],
                capture_output=True,
                text=True,
                check=False,
                timeout=15,
            )
            kind = "systemd_user"
            for ln in (cp.stdout or "").splitlines():
                parts = ln.split()
                if not parts:
                    continue
                unit = parts[0]
                active = subprocess.run(
                    ["systemctl", "--user", "is-active", unit],
                    capture_output=True,
                    text=True,
                    check=False,
                    timeout=5,
                )
                st = (active.stdout or "").strip()
                if st == "active":
                    ws = "running"
                elif st == "failed":
                    ws = "failed"
                else:
                    ws = "stopped"
                services.append({"name": unit, "state": ws, "status": st})

        # Dedup by name
        seen: set[str] = set()
        uniq: list[dict[str, Any]] = []
        for s in services:
            if s["name"] in seen:
                continue
            seen.add(s["name"])
            uniq.append(s)
        return _aggregate(uniq, prefix=prefix, kind=kind)
    except Exception as e:
        return {
            "state": "failed",
            "name": prefix,
            "kind": kind,
            "detail": str(e),
            "services": [],
            "count": 0,
            "running": 0,
        }
