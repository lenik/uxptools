"""Windows (MODE=win32) lifecycle for uxplocal — process supervisor + PID files.

Uses runtime/win32 prefix (sslocal / xray / v2ray-plugin / proxy-router).
Works on Windows and can be invoked remotely via python -m uxp.lifecycle.win32.
"""
from __future__ import annotations

import os
import signal
import subprocess
import sys
import time
from pathlib import Path

from uxp.lifecycle.render import render_uxplocal
from uxp.util.envfile import load_env


def _is_windows() -> bool:
    return os.name == "nt" or sys.platform.startswith("win")


def resolve_win32ports(root: Path, env: dict[str, str] | None = None) -> Path:
    """UXP_RUNTIME / WIN32PORTS → Program Files\\uxptools\\runtime\\win32 → repo runtime/win32."""
    env = env or load_env(root / ".env")
    candidates: list[Path] = []
    for key in ("UXP_RUNTIME", "WIN32PORTS", "UXP_WIN32PORTS"):
        v = env.get(key) or os.environ.get(key)
        if v:
            candidates.append(Path(v))
    candidates.append(Path(r"C:/Program Files/uxptools/runtime/win32"))
    candidates.append(Path(r"C:/uxp/runtime/win32"))
    candidates.append(Path(r"C:/uxp/win32ports"))  # legacy
    # repo-relative (dev tree)
    for p in [root, *root.parents]:
        if (p / "runtime" / "win32" / "bin").is_dir():
            candidates.append(p / "runtime" / "win32")
            break
        if (p / "port" / "win32").is_dir():
            candidates.append(p / "runtime" / "win32")
            break
        if (p / "win32ports" / "bin").is_dir():
            candidates.append(p / "win32ports")
            break
    for c in candidates:
        if (c / "bin").is_dir():
            return c.resolve()
    return candidates[0].resolve()


def _bin(ports: Path, name: str) -> Path:
    """Resolve name.exe preferring .exe (runtime/win32 PE binaries)."""
    exe = ports / "bin" / (name if name.lower().endswith(".exe") else f"{name}.exe")
    if exe.is_file():
        return exe
    bare = ports / "bin" / name
    if bare.is_file():
        return bare
    raise FileNotFoundError(f"missing {exe} (build: make -C port/win32 install PREFIX=runtime/win32)")


def _python() -> str:
    return sys.executable or ("python" if _is_windows() else "python3")


def _pid_dir(root: Path) -> Path:
    d = root / ".run"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _write_pid(root: Path, name: str, pid: int) -> None:
    (_pid_dir(root) / f"{name}.pid").write_text(str(pid) + "\n", encoding="utf-8")


def _read_pid(root: Path, name: str) -> int | None:
    p = _pid_dir(root) / f"{name}.pid"
    if not p.is_file():
        return None
    try:
        return int(p.read_text(encoding="utf-8").strip())
    except ValueError:
        return None


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if _is_windows():
        # OpenProcess via tasklist is heavy; use os.kill(pid, 0) which works on Win for existence in recent CPython
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
        except SystemError:
            return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _kill_pid(pid: int) -> None:
    if pid <= 0:
        return
    if _is_windows():
        subprocess.call(
            ["taskkill", "/PID", str(pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        return
    for _ in range(20):
        if not _pid_alive(pid):
            return
        time.sleep(0.1)
    try:
        os.kill(pid, signal.SIGKILL)
    except OSError:
        pass


def _stop_named(root: Path, name: str) -> None:
    pid = _read_pid(root, name)
    if pid and _pid_alive(pid):
        _kill_pid(pid)
    p = _pid_dir(root) / f"{name}.pid"
    if p.is_file():
        p.unlink(missing_ok=True)


def _ps_quote(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def _spawn(cmd: list[str], *, log: Path, cwd: Path, env: dict[str, str]) -> int:
    log.parent.mkdir(parents=True, exist_ok=True)
    if not _is_windows():
        logf = open(log, "ab", buffering=0)
        proc = subprocess.Popen(
            cmd,
            cwd=str(cwd),
            env=env,
            stdout=logf,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
            close_fds=True,
        )
        return int(proc.pid)

    # Windows OpenSSH sessions run inside a Job that kills the tree when the
    # remote command exits. Win32_Process.Create (WMI/CIM) starts outside that job.
    exe, *args = cmd
    path_extra = env.get("PATH", "")
    # Build a cmd.exe line: set PATH then run exe with redirected logs.
    # Quote args for cmd.exe.
    def _cmd_quote(s: str) -> str:
        if not s or any(c in s for c in ' \t"&<>|^()'):
            return '"' + s.replace('"', '\\"') + '"'
        return s

    arg_s = " ".join(_cmd_quote(a) for a in args)
    # Use a wrapper so we can capture the real child PID after cmd starts exe.
    # CommandLine starts cmd which launches exe; we record cmd PID then resolve child.
    cmdline = (
        f'cmd.exe /c set "PATH={path_extra}"&& '
        f"{_cmd_quote(exe)} {arg_s} >> {_cmd_quote(str(log))} 2>&1"
    )
    ps = (
        f"$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create "
        f"-Arguments @{{ CommandLine = {_ps_quote(cmdline)}; "
        f"CurrentDirectory = {_ps_quote(str(cwd))} }}; "
        f"if ($r.ReturnValue -ne 0) {{ throw \"Win32_Process.Create failed: $($r.ReturnValue)\" }}; "
        f"Start-Sleep -Milliseconds 400; "
        f"$cmdPid = [int]$r.ProcessId; "
        f"$child = Get-CimInstance Win32_Process | Where-Object {{ $_.ParentProcessId -eq $cmdPid }} | "
        f"Select-Object -First 1; "
        f"if ($child) {{ Write-Output $child.ProcessId }} else {{ Write-Output $cmdPid }}"
    )
    cp = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps],
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    out = (cp.stdout or "").strip().splitlines()
    if cp.returncode != 0 or not out:
        raise RuntimeError(
            f"WMI spawn failed for {exe}: rc={cp.returncode} stderr={cp.stderr!r} stdout={cp.stdout!r}"
        )
    return int(out[-1].strip())


def prepare(root: Path | str) -> None:
    root = Path(root)
    (root / "log" / "proxy-router").mkdir(parents=True, exist_ok=True)
    _pid_dir(root)
    render_uxplocal(root)


def up(root: Path | str) -> int:
    root = Path(root)
    prepare(root)
    env_file = load_env(root / ".env")
    ports = resolve_win32ports(root, env_file)
    bindir = str((ports / "bin").resolve())
    child_env = os.environ.copy()
    # Ensure plugin discovery (v2ray-plugin.exe) and sslocal find neighbors
    path_sep = ";" if _is_windows() else ":"
    child_env["PATH"] = bindir + path_sep + child_env.get("PATH", "")
    child_env["UXP_RUNTIME"] = str(ports)
    child_env["WIN32PORTS"] = str(ports)  # compat

    port_base = env_file.get("PORT_BASE")
    if not port_base:
        print(f"PORT_BASE missing in {root}/.env", file=sys.stderr)
        return 1

    # Stop previous run of same instance before restarting
    down(root)

    conf = root / "conf"
    log = root / "log"

    # tiers 1–4: sslocal
    sslocal = _bin(ports, "sslocal")
    for tier in (1, 2, 3, 4):
        cfg = conf / f"ssl{tier}.json"
        if not cfg.is_file():
            continue
        name = f"ssl{tier}"
        pid = _spawn(
            [str(sslocal), "-c", str(cfg)],
            log=log / f"{name}.log",
            cwd=root,
            env=child_env,
        )
        _write_pid(root, name, pid)

    # xray clients
    xray = _bin(ports, "xray")
    xray_cfgs = []
    rc = conf / "reality-client.json"
    if rc.is_file():
        xray_cfgs.append(("reality-client", rc))
    for cfg in sorted(conf.glob("xray-t*.json")):
        xray_cfgs.append((cfg.stem, cfg))
    for name, cfg in xray_cfgs:
        pid = _spawn(
            [str(xray), "run", "-config", str(cfg)],
            log=log / f"{name}.log",
            cwd=root,
            env=child_env,
        )
        _write_pid(root, name, pid)

    # proxy-router
    if env_file.get("UXP_ROUTER_ENABLE", "1") not in ("0", "false", "no"):
        from uxp.tiers import router_backends, router_port as tier_router_port

        router_port = env_file.get("UXP_ROUTER_PORT") or str(tier_router_port(port_base))
        pr = ports / "lib" / "proxy-router" / "proxy_router.py"
        if not pr.is_file():
            # fallback to repo tree when developing
            from uxp.util.paths import find_repo_root

            alt = find_repo_root() / "subprojects" / "proxy-router" / "proxy_router.py"
            if alt.is_file():
                pr = alt
        if pr.is_file():
            backends = router_backends(port_base)
            log_dir = log / "proxy-router"
            log_dir.mkdir(parents=True, exist_ok=True)
            pid = _spawn(
                [
                    _python(),
                    str(pr),
                    "--listen",
                    f"0.0.0.0:{router_port}",
                    "--backends",
                    backends,
                    "--log-dir",
                    str(log_dir),
                ],
                log=log / "proxy-router-main.log",
                cwd=root,
                env=child_env,
            )
            _write_pid(root, "proxy-router", pid)

    print(status(root))
    return 0


def down(root: Path | str) -> int:
    root = Path(root)
    names: list[str] = []
    for tier in (1, 2, 3, 4):
        names.append(f"ssl{tier}")
    names.append("reality-client")
    for cfg in sorted((root / "conf").glob("xray-t*.json")) if (root / "conf").is_dir() else []:
        names.append(cfg.stem)
    names.append("proxy-router")
    # Also stop any leftover pid files
    run = root / ".run"
    if run.is_dir():
        for p in run.glob("*.pid"):
            n = p.stem
            if n not in names:
                names.append(n)
    for name in names:
        _stop_named(root, name)
    return 0


def status(root: Path | str) -> str:
    root = Path(root)
    env = load_env(root / ".env")
    lines = [f"{root.name} MODE=win32 PORT_BASE={env.get('PORT_BASE', '?')}"]
    try:
        ports = resolve_win32ports(root, env)
        lines.append(f"UXP_RUNTIME={ports}")
    except Exception as e:
        lines.append(f"UXP_RUNTIME=ERR:{e}")
    run = root / ".run"
    if not run.is_dir():
        lines.append("(no .run/)")
        return "\n".join(lines)
    try:
        pid_files = sorted(run.glob("*.pid"))
    except OSError as e:
        lines.append(f"(.run list error: {e})")
        return "\n".join(lines)
    for p in pid_files:
        try:
            stem = p.stem
        except OSError:
            continue
        pid = _read_pid(root, stem)
        alive = bool(pid and _pid_alive(pid))
        lines.append(f"  {stem}: pid={pid} {'UP' if alive else 'DOWN'}")
    return "\n".join(lines)


def logs(root: Path | str, *, follow: bool = False, lines: int = 200) -> int:
    root = Path(root)
    log = root / "log"
    files = sorted(log.glob("*.log")) if log.is_dir() else []
    if not files:
        print("(no logs)", file=sys.stderr)
        return 1
    # print tails of each
    for f in files:
        print(f"===== {f.name} =====")
        try:
            text = f.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError as e:
            print(f"(read error: {e})")
            continue
        for line in text[-lines:]:
            print(line)
    if follow:
        print("follow not implemented for win32; re-run status/logs", file=sys.stderr)
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = list(argv if argv is not None else sys.argv[1:])
    if len(argv) < 2:
        print("usage: python -m uxp.lifecycle.win32 {prepare|up|down|status|logs} <instance-dir>", file=sys.stderr)
        return 2
    cmd, root_s = argv[0], argv[1]
    root = Path(root_s)
    if cmd == "prepare":
        prepare(root)
        return 0
    if cmd == "up":
        return up(root)
    if cmd == "down":
        return down(root)
    if cmd == "status":
        print(status(root))
        return 0
    if cmd == "logs":
        return logs(root, follow=False)
    print(f"unknown command: {cmd}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
