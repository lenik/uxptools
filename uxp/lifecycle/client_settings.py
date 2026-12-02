"""uxp-web client settings: default node, proxy/dns modes, 分流 apply."""
from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from uxp.lifecycle.sysproxy import get_system_proxy, set_system_proxy

PROXY_MODES = ("none", "global", "smart", "foreigns")
DNS_MODES = ("none", "global", "smart")

DEFAULTS: dict[str, Any] = {
    "proxy_mode": "none",
    "dns_mode": "none",
    "default_node": None,
    "split_proxy_listen": "127.0.0.1:17890",
    "split_dns_listen": "127.0.0.1:15353",
}


def _tools_root() -> Path:
    env = os.environ.get("UXP_TOOLS") or os.environ.get("UXP_REPO")
    if env:
        return Path(env)
    if sys.platform == "win32":
        return Path(r"C:\Program Files\uxptools")
    return Path("/usr/share/uxptools")


def _repo_root() -> Path:
    return Path(os.environ.get("UXP_REPO") or Path(__file__).resolve().parents[2])


def settings_path() -> Path:
    override = os.environ.get("UXP_CLIENT_SETTINGS")
    if override:
        return Path(override)
    tools = _tools_root()
    cfg = tools / "config" / "client.json"
    if tools.exists() or sys.platform == "win32":
        return cfg
    return _repo_root() / "config" / "client.json"


def load_settings() -> dict[str, Any]:
    path = settings_path()
    data = dict(DEFAULTS)
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                data.update({k: raw[k] for k in DEFAULTS if k in raw})
                if "default_node" in raw:
                    data["default_node"] = raw["default_node"]
        except Exception:
            pass
    data["path"] = str(path)
    return data


def save_settings(data: dict[str, Any], *, merge: bool = True) -> dict[str, Any]:
    path = settings_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    base = load_settings() if merge else dict(DEFAULTS)
    out = {k: base.get(k, DEFAULTS[k]) for k in DEFAULTS}
    for k in DEFAULTS:
        if k in data:
            out[k] = data[k]
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    out["path"] = str(path)
    return out


def _parse_listen(spec: str) -> tuple[str, int]:
    host, _, port_s = spec.rpartition(":")
    return (host or "127.0.0.1"), int(port_s)


def _pid_dir() -> Path:
    d = settings_path().parent / "run"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _write_pid(name: str, pid: int) -> None:
    (_pid_dir() / f"{name}.pid").write_text(str(pid), encoding="ascii")


def _read_pid(name: str) -> int | None:
    p = _pid_dir() / f"{name}.pid"
    if not p.is_file():
        return None
    try:
        return int(p.read_text(encoding="ascii").strip())
    except Exception:
        return None


def _stop_named(name: str) -> None:
    pid = _read_pid(name)
    if not pid:
        return
    try:
        if sys.platform == "win32":
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T", "/F"],
                capture_output=True,
                check=False,
            )
        else:
            os.kill(pid, signal.SIGTERM)
    except Exception:
        pass
    p = _pid_dir() / f"{name}.pid"
    if p.is_file():
        p.unlink(missing_ok=True)


def _find_script(rel: str) -> Path | None:
    cands = [
        _repo_root() / rel,
        _tools_root() / "runtime" / "win32" / "lib" / rel.split("/", 1)[-1],
        _tools_root() / rel,
    ]
    # also flat under runtime/lib
    name = Path(rel).name
    cands += [
        _repo_root() / "subprojects" / "split-proxy" / name,
        _repo_root() / "subprojects" / "split-dns" / name,
        _tools_root() / "runtime" / "win32" / "lib" / "split-proxy" / name,
        _tools_root() / "runtime" / "win32" / "lib" / "split-dns" / name,
    ]
    for c in cands:
        if c.is_file():
            return c
    return None


def _data_dir() -> Path:
    for c in (
        _tools_root() / "runtime" / "win32" / "lib" / "split-data",
        _repo_root() / "subprojects" / "split-data",
        settings_path().parent / "split-data",
    ):
        if c.is_dir():
            return c
    d = _repo_root() / "subprojects" / "split-data"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _spawn_python(script: Path, args: list[str], log_name: str) -> int:
    py = os.environ.get("UXP_PYTHON") or ("python" if sys.platform == "win32" else "python3")
    log_dir = settings_path().parent / "log"
    log_dir.mkdir(parents=True, exist_ok=True)
    out = log_dir / f"{log_name}.log"
    err = log_dir / f"{log_name}.log.err"
    cmd = [py, str(script), *args]
    if sys.platform == "win32":
        # OpenSSH / console jobs kill children on exit — break away + detach.
        # Prefer WMI Create (same pattern as win32 supervisor) for a stable PID.
        try:
            return _spawn_python_wmi(py, script, args, out, err)
        except Exception:
            creationflags = (
                getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
                | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
                | getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
                | 0x01000000  # CREATE_BREAKAWAY_FROM_JOB
            )
            with open(out, "ab", buffering=0) as fo, open(err, "ab", buffering=0) as fe:
                proc = subprocess.Popen(
                    cmd,
                    stdout=fo,
                    stderr=fe,
                    stdin=subprocess.DEVNULL,
                    cwd=str(script.parent),
                    creationflags=creationflags,
                    close_fds=True,
                )
            return int(proc.pid)
    with open(out, "ab", buffering=0) as fo, open(err, "ab", buffering=0) as fe:
        proc = subprocess.Popen(
            cmd,
            stdout=fo,
            stderr=fe,
            stdin=subprocess.DEVNULL,
            cwd=str(script.parent),
            start_new_session=True,
            close_fds=True,
        )
    return int(proc.pid)


def _spawn_python_wmi(
    py: str, script: Path, args: list[str], out: Path, err: Path
) -> int:
    """Write a tiny .cmd launcher and Start-Process it (space-safe, job-breakaway)."""
    run = settings_path().parent / "run"
    run.mkdir(parents=True, exist_ok=True)
    bat = run / f"_spawn_{script.stem}.cmd"

    def _cmd_quote(s: str) -> str:
        # cmd.exe quoting: wrap in " and double embedded "
        return '"' + s.replace('"', '""') + '"'

    parts = [_cmd_quote(py), _cmd_quote(str(script)), *(_cmd_quote(a) for a in args)]
    bat.write_text(
        "\r\n".join(
            [
                "@echo off",
                f"cd /d {_cmd_quote(str(script.parent))}",
                " ".join(parts) + f" >>{_cmd_quote(str(out))} 2>>{_cmd_quote(str(err))}",
            ]
        )
        + "\r\n",
        encoding="utf-8",
    )

    def _ps_quote(s: str) -> str:
        return "'" + s.replace("'", "''") + "'"

    # Win32_Process.Create breaks out of the OpenSSH job object.
    cmdline = f"cmd.exe /c {_cmd_quote(str(bat))}"
    ps = f"""
$ErrorActionPreference = 'Stop'
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{{
  CommandLine = {_ps_quote(cmdline)}
  CurrentDirectory = {_ps_quote(str(script.parent))}
}}
if ($r.ReturnValue -ne 0) {{ throw "Win32_Process.Create rc=$($r.ReturnValue)" }}
Start-Sleep -Milliseconds 600
$kids = Get-CimInstance Win32_Process | Where-Object {{
  $_.Name -match '^python' -and $_.CommandLine -and $_.CommandLine.Contains('{script.name}')
}} | Sort-Object CreationDate -Descending
$pidOut = if ($kids) {{ $kids[0].ProcessId }} else {{ $r.ProcessId }}
Write-Output $pidOut
"""
    cp = subprocess.run(
        ["powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
        capture_output=True,
        text=True,
        check=False,
        timeout=20,
    )
    if cp.returncode != 0:
        raise RuntimeError(cp.stderr or cp.stdout or "WMI spawn failed")
    line_out = (cp.stdout or "").strip().splitlines()
    if not line_out:
        raise RuntimeError("WMI spawn returned no pid")
    return int(line_out[-1].strip())


def _upstream_from_node(node: dict[str, Any] | None) -> str | None:
    if not node or not isinstance(node, dict):
        return None
    port = node.get("port")
    if not port:
        return None
    host = node.get("host") or "127.0.0.1"
    return f"{host}:{int(port)}"


def apply_settings(data: dict[str, Any] | None = None) -> dict[str, Any]:
    """Start/stop 分流 services and apply/clear system proxy + DNS."""
    cfg = save_settings(data) if data is not None else load_settings()
    proxy_mode = (cfg.get("proxy_mode") or "none").lower()
    dns_mode = (cfg.get("dns_mode") or "none").lower()
    if proxy_mode not in PROXY_MODES:
        proxy_mode = "none"
    if dns_mode not in DNS_MODES:
        dns_mode = "none"

    upstream = _upstream_from_node(cfg.get("default_node"))
    data_dir = _data_dir()
    result: dict[str, Any] = {
        "ok": True,
        "settings": cfg,
        "proxy_mode": proxy_mode,
        "dns_mode": dns_mode,
        "upstream": upstream,
        "actions": [],
    }

    # --- split proxy ---
    _stop_named("split-proxy")
    if proxy_mode != "none":
        if not upstream:
            result["ok"] = False
            result["error"] = "default_node required when proxy_mode != none"
            set_system_proxy(enable=False)
            return result
        script = _find_script("subprojects/split-proxy/split_proxy.py")
        if not script:
            result["ok"] = False
            result["error"] = "split_proxy.py not found"
            return result
        listen = cfg.get("split_proxy_listen") or DEFAULTS["split_proxy_listen"]
        pid = _spawn_python(
            script,
            [
                "--listen",
                listen,
                "--upstream",
                f"socks5://{upstream}",
                "--mode",
                proxy_mode,
                "--data-dir",
                str(data_dir),
            ],
            "split-proxy",
        )
        _write_pid("split-proxy", pid)
        result["actions"].append(f"started split-proxy pid={pid} listen={listen}")
        time.sleep(0.4)
        host, port = _parse_listen(listen)
        sp = set_system_proxy(enable=True, socks_host=host, socks_port=port, kind="http")
        result["system_proxy"] = sp
        if not sp.get("ok"):
            result["ok"] = False
            result["error"] = sp.get("error") or "set_system_proxy failed"
    else:
        set_system_proxy(enable=False)
        result["actions"].append("cleared system proxy")
        result["system_proxy"] = get_system_proxy()

    # --- split dns ---
    _stop_named("split-dns")
    if dns_mode != "none":
        if not upstream and dns_mode == "global":
            result["ok"] = False
            result["error"] = (result.get("error") or "") + "; default_node required for dns global"
        script = _find_script("subprojects/split-dns/split_dns.py")
        if not script:
            result["ok"] = False
            result["error"] = (result.get("error") or "") + "; split_dns.py not found"
        else:
            listen = cfg.get("split_dns_listen") or DEFAULTS["split_dns_listen"]
            args = [
                "--listen",
                listen,
                "--mode",
                dns_mode,
                "--data-dir",
                str(data_dir),
                "--direct-dns",
                "223.5.5.5",
            ]
            if upstream:
                args += ["--upstream-socks", upstream, "--remote-dns", "8.8.8.8"]
            pid = _spawn_python(script, args, "split-dns")
            _write_pid("split-dns", pid)
            result["actions"].append(f"started split-dns pid={pid} listen={listen}")
            time.sleep(0.3)
            dns_host, dns_port = _parse_listen(listen)
            # Win32 system DNS is IP-only (implies :53). Only rewrite adapters when
            # we actually bound :53; otherwise leave DNS alone and report the listen.
            if dns_port == 53:
                result["system_dns"] = _apply_system_dns(enable=True, server=dns_host or "127.0.0.1")
            else:
                result["system_dns"] = {
                    "ok": True,
                    "applied": False,
                    "listen": listen,
                    "detail": "system DNS unchanged — bind split-dns to :53 to auto-apply",
                }
                result["actions"].append(
                    f"note: split-dns on {listen}; point apps/OS DNS at that host:port or use :53"
                )
    else:
        result["system_dns"] = _apply_system_dns(enable=False)
        result["actions"].append("cleared system dns override")

    return result


def set_default_node(node: dict[str, Any]) -> dict[str, Any]:
    cfg = load_settings()
    cfg["default_node"] = {
        "instance": node.get("instance"),
        "kind": node.get("kind") or "tier",
        "tier": node.get("tier"),
        "port": int(node["port"]) if node.get("port") is not None else None,
        "host": node.get("host") or "127.0.0.1",
        "label": node.get("label"),
    }
    save_settings(cfg)
    # If modes active, re-apply so upstream updates
    if (cfg.get("proxy_mode") or "none") != "none" or (cfg.get("dns_mode") or "none") != "none":
        return apply_settings(cfg)
    return {"ok": True, "settings": load_settings(), "actions": ["default_node saved"]}


def _apply_system_dns(*, enable: bool, server: str = "127.0.0.1") -> dict[str, Any]:
    if sys.platform != "win32":
        return {"ok": True, "supported": False, "detail": "dns apply is win32-only for now"}
    if enable:
        ps = rf"""
$ErrorActionPreference = 'Stop'
Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object {{ $_.ServerAddresses }} | ForEach-Object {{
  Set-DnsClientServerAddress -InterfaceIndex $_.InterfaceIndex -ServerAddresses @('{server}') -ErrorAction SilentlyContinue
}}
Write-Output '{{"ok":true,"server":"{server}"}}'
"""
    else:
        ps = r"""
$ErrorActionPreference = 'Continue'
Get-DnsClientServerAddress -AddressFamily IPv4 | ForEach-Object {
  Set-DnsClientServerAddress -InterfaceIndex $_.InterfaceIndex -ResetServerAddresses -ErrorAction SilentlyContinue
}
Write-Output '{"ok":true,"reset":true}'
"""
    try:
        cp = subprocess.run(
            ["powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
        raw = (cp.stdout or "").strip().splitlines()
        line = raw[-1] if raw else "{}"
        return json.loads(line)
    except Exception as e:
        return {"ok": False, "error": str(e)}


def main(argv: list[str] | None = None) -> int:
    argv = list(argv or sys.argv[1:])
    if not argv or argv[0] in ("get", "show"):
        print(json.dumps(load_settings(), ensure_ascii=False))
        return 0
    if argv[0] == "apply":
        raw = json.loads(argv[1]) if len(argv) > 1 else None
        print(json.dumps(apply_settings(raw), ensure_ascii=False))
        return 0
    if argv[0] == "set-default":
        node = json.loads(argv[1])
        print(json.dumps(set_default_node(node), ensure_ascii=False))
        return 0
    print("usage: client_settings get|apply [json]|set-default json", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
