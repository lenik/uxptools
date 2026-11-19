"""Start/stop a single local channel (tier), smart router, or server tier."""
from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

from uxp.core.instance import Instance, Role
from uxp.lifecycle.ops import _inst
from uxp.tiers import TIER_COUNT, TIER_META, local_port, remote_port_for, router_backends, router_port
from uxp.util.paths import find_repo_root


def _local_spec(tier: int) -> dict[str, str]:
    if tier < 1 or tier > TIER_COUNT:
        raise ValueError(f"tier must be 1..{TIER_COUNT}")
    if tier <= 4:
        return {"tag": f"ssl{tier}", "kind": "ss-local", "conf": f"ssl{tier}.json"}
    if tier == 5:
        return {"tag": "xray-client", "kind": "xray", "conf": "reality-client.json"}
    return {"tag": f"xray-t{tier}", "kind": "xray", "conf": f"xray-t{tier}.json"}


def _serv_spec(tier: int) -> dict[str, Any]:
    if tier < 1 or tier > TIER_COUNT:
        raise ValueError(f"tier must be 1..{TIER_COUNT}")
    meta = TIER_META[tier]
    if tier <= 4:
        port = int(meta.get("backend_port") or meta["remote_port"] or remote_port_for(tier))
        return {"tag": f"ss-{port}", "kind": "ss-server", "conf": f"ss-{port}.json", "port": port}
    if tier == 5:
        port = int(meta["remote_port"])
        return {"tag": "xray-reality", "kind": "xray", "conf": "reality-server.json", "port": port}
    port = int(meta["remote_port"])
    return {"tag": "xray-extra", "kind": "xray", "conf": "xray-extra-server.json", "port": port}


def _container_name(inst: Instance) -> str:
    return (inst.env.get("CONTAINER_NAME") or inst.name).strip()


def _unit_prefix(path: Path) -> str:
    return "uxp-" + path.name.replace(".", "-")


def _systemctl_user(*args: str) -> int:
    return subprocess.call(["systemctl", "--user", *args])


def _docker_exec(name: str, script: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["docker", "exec", name, "sh", "-c", script],
        capture_output=True,
        text=True,
        check=False,
    )


def channel_up(
    obj: Instance | Path | str,
    *,
    tier: int | None = None,
    router: bool = False,
    host: str | None = None,
    user: str | None = None,
) -> dict[str, Any]:
    return _channel(obj, up=True, tier=tier, router=router, host=host, user=user)


def channel_down(
    obj: Instance | Path | str,
    *,
    tier: int | None = None,
    router: bool = False,
    host: str | None = None,
    user: str | None = None,
) -> dict[str, Any]:
    return _channel(obj, up=False, tier=tier, router=router, host=host, user=user)


def _channel(
    obj: Instance | Path | str,
    *,
    up: bool,
    tier: int | None,
    router: bool,
    host: str | None,
    user: str | None,
) -> dict[str, Any]:
    inst = _inst(obj)
    if host:
        if router:
            raise ValueError("router control is local-only")
        if tier is None:
            raise ValueError("tier required for remote channel control")
        return _remote_serv_tier(inst, int(tier), up=up, host=host, user=user)
    if inst.role == Role.LOCAL:
        if router:
            return _local_router(inst, up=up)
        if tier is None:
            raise ValueError("tier or router required")
        return _local_tier(inst, int(tier), up=up)
    if inst.role == Role.SERV:
        if router:
            raise ValueError("router control is local-only")
        if tier is None:
            raise ValueError("tier required")
        return _serv_tier(inst, int(tier), up=up)
    raise ValueError(f"unsupported role {inst.role}")


def _local_tier(inst: Instance, tier: int, *, up: bool) -> dict[str, Any]:
    spec = _local_spec(tier)
    pb = inst.port_base
    if not pb:
        raise ValueError("PORT_BASE missing")
    port = local_port(pb, tier)
    tag = spec["tag"]
    mode = (inst.mode or "docker").lower()

    if mode == "bare":
        return _bare_tier(inst, tier, spec, port, up=up)

    cname = _container_name(inst)
    conf = f"/etc/uxp/{spec['conf']}"
    pid = f"/var/run/uxp/{tag}.pid"
    log = f"/var/log/uxp/{tag}.log"
    if not up:
        script = (
            f"pid=$(cat {pid} 2>/dev/null || true); "
            f"[ -n \"$pid\" ] && kill \"$pid\" 2>/dev/null || true; "
            f"rm -f {pid}; "
            f"fuser -k {port}/tcp 2>/dev/null || true; "
            f"true"
        )
        cp = _docker_exec(cname, script)
        return _result(cp, mode="docker", tier=tier, tag=tag, port=port, action="down")

    start = f"ss-local -c {conf} -u" if spec["kind"] == "ss-local" else f"xray run -config {conf}"
    script = (
        f"pid=$(cat {pid} 2>/dev/null || true); "
        f"[ -n \"$pid\" ] && kill -0 \"$pid\" 2>/dev/null && exit 0; "
        f"rm -f {pid}; "
        f"fuser -k {port}/tcp 2>/dev/null || true; "
        f"if [ ! -f {conf} ]; then echo missing {conf} >&2; exit 2; fi; "
        f"nohup {start} >>{log} 2>&1 & echo $! >{pid}; "
        f"sleep 0.25; kill -0 $(cat {pid}) 2>/dev/null"
    )
    cp = _docker_exec(cname, script)
    return _result(cp, mode="docker", tier=tier, tag=tag, port=port, action="up")


def _bare_tier(
    inst: Instance,
    tier: int,
    spec: dict[str, str],
    port: int,
    *,
    up: bool,
) -> dict[str, Any]:
    from uxp.lifecycle.render import render_uxplocal

    render_uxplocal(inst.path)
    tag = spec["tag"]
    conf = inst.path / "conf" / spec["conf"]
    uname = f"{_unit_prefix(inst.path)}-{tag}.service"
    unit_dir = Path.home() / ".config/systemd/user"
    unit_dir.mkdir(parents=True, exist_ok=True)
    (inst.path / "log").mkdir(parents=True, exist_ok=True)

    if spec["kind"] == "ss-local":
        exe = f"/usr/bin/ss-local -c {conf} -u"
    else:
        exe = f"/usr/bin/xray run -config {conf}"

    body = f"""[Unit]
Description=uxplocal {inst.name} {tag}
After=network-online.target

[Service]
Type=simple
ExecStart={exe}
Restart=on-failure
RestartSec=2
StandardOutput=append:{inst.path}/log/{tag}.log
StandardError=append:{inst.path}/log/{tag}.log

[Install]
WantedBy=default.target
"""
    (unit_dir / uname).write_text(body, encoding="utf-8")
    _systemctl_user("daemon-reload")
    if up:
        if not conf.is_file():
            raise ValueError(f"missing conf {conf}")
        rc = _systemctl_user("enable", "--now", uname)
    else:
        rc = _systemctl_user("stop", uname)
        _systemctl_user("disable", uname)
    return {
        "ok": rc == 0,
        "mode": "bare",
        "tier": tier,
        "tag": tag,
        "port": port,
        "unit": uname,
        "action": "up" if up else "down",
    }


def _local_router(inst: Instance, *, up: bool) -> dict[str, Any]:
    pb = inst.port_base
    if not pb:
        raise ValueError("PORT_BASE missing")
    port = router_port(pb)
    tag = "proxy-router"
    mode = (inst.mode or "docker").lower()

    if mode == "bare":
        from uxp.lifecycle.render import render_uxplocal

        render_uxplocal(inst.path)
        uname = f"{_unit_prefix(inst.path)}-router.service"
        unit_dir = Path.home() / ".config/systemd/user"
        unit_dir.mkdir(parents=True, exist_ok=True)
        pr = find_repo_root() / "subprojects" / "proxy-router" / "proxy_router.py"
        log_dir = inst.path / "log" / "proxy-router"
        log_dir.mkdir(parents=True, exist_ok=True)
        backends = router_backends(pb)
        body = f"""[Unit]
Description=uxplocal {inst.name} proxy-router
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 {pr} --listen 0.0.0.0:{port} --backends {backends} --log-dir {log_dir}
Restart=on-failure
RestartSec=2
StandardOutput=append:{inst.path}/log/proxy-router-main.log
StandardError=append:{inst.path}/log/proxy-router-main.log

[Install]
WantedBy=default.target
"""
        (unit_dir / uname).write_text(body, encoding="utf-8")
        _systemctl_user("daemon-reload")
        if up:
            rc = _systemctl_user("enable", "--now", uname)
        else:
            rc = _systemctl_user("stop", uname)
            _systemctl_user("disable", uname)
        return {
            "ok": rc == 0,
            "mode": "bare",
            "router": True,
            "port": port,
            "unit": uname,
            "action": "up" if up else "down",
        }

    cname = _container_name(inst)
    pid = f"/var/run/uxp/{tag}.pid"
    log = "/var/log/uxp/proxy-router-main.log"
    if not up:
        script = (
            f"pid=$(cat {pid} 2>/dev/null || true); "
            f"[ -n \"$pid\" ] && kill \"$pid\" 2>/dev/null || true; "
            f"rm -f {pid}; "
            f"fuser -k {port}/tcp 2>/dev/null || true; "
            f"true"
        )
        cp = _docker_exec(cname, script)
        return _result(cp, mode="docker", router=True, port=port, action="down", tag=tag)

    backends = router_backends(pb)
    script = (
        f"pid=$(cat {pid} 2>/dev/null || true); "
        f"[ -n \"$pid\" ] && kill -0 \"$pid\" 2>/dev/null && exit 0; "
        f"rm -f {pid}; "
        f"fuser -k {port}/tcp 2>/dev/null || true; "
        f"mkdir -p /var/log/uxp/proxy-router; "
        f"nohup python3 /opt/proxy-router/proxy_router.py "
        f"--listen 0.0.0.0:{port} --backends '{backends}' "
        f"--log-dir /var/log/uxp/proxy-router >>{log} 2>&1 & echo $! >{pid}; "
        f"sleep 0.25; kill -0 $(cat {pid}) 2>/dev/null"
    )
    cp = _docker_exec(cname, script)
    return _result(cp, mode="docker", router=True, port=port, action="up", tag=tag)


def _serv_tier(inst: Instance, tier: int, *, up: bool) -> dict[str, Any]:
    spec = _serv_spec(tier)
    port = int(spec["port"])
    tag = str(spec["tag"])
    mode = (inst.mode or "docker").lower()

    if mode == "bare":
        return _bare_serv_tier(inst, tier, spec, up=up)

    cname = _container_name(inst)
    conf = f"/etc/uxp/{spec['conf']}"
    pid = f"/var/run/uxp/{tag}.pid"
    log = f"/var/log/uxp/{tag}.log"
    if not up:
        script = (
            f"pid=$(cat {pid} 2>/dev/null || true); "
            f"[ -n \"$pid\" ] && kill \"$pid\" 2>/dev/null || true; "
            f"rm -f {pid}; "
            f"fuser -k {port}/tcp 2>/dev/null || true; "
            f"true"
        )
        cp = _docker_exec(cname, script)
        return _result(cp, mode="docker", tier=tier, tag=tag, port=port, action="down")

    start = f"ss-server -c {conf} -u" if spec["kind"] == "ss-server" else f"xray run -config {conf}"
    script = (
        f"pid=$(cat {pid} 2>/dev/null || true); "
        f"[ -n \"$pid\" ] && kill -0 \"$pid\" 2>/dev/null && exit 0; "
        f"rm -f {pid}; "
        f"fuser -k {port}/tcp 2>/dev/null || true; "
        f"if [ ! -f {conf} ]; then echo missing {conf} >&2; exit 2; fi; "
        f"nohup {start} >>{log} 2>&1 & echo $! >{pid}; "
        f"sleep 0.25; kill -0 $(cat {pid}) 2>/dev/null"
    )
    cp = _docker_exec(cname, script)
    return _result(cp, mode="docker", tier=tier, tag=tag, port=port, action="up")


def _bare_serv_tier(
    inst: Instance,
    tier: int,
    spec: dict[str, Any],
    *,
    up: bool,
) -> dict[str, Any]:
    from uxp.lifecycle.render import render_uxpserv

    render_uxpserv(inst.path)
    tag = str(spec["tag"])
    port = int(spec["port"])
    conf = inst.path / "conf" / str(spec["conf"])
    uname = f"{_unit_prefix(inst.path)}-{tag}.service"
    unit_dir = Path.home() / ".config/systemd/user"
    unit_dir.mkdir(parents=True, exist_ok=True)
    (inst.path / "log").mkdir(parents=True, exist_ok=True)

    if spec["kind"] == "ss-server":
        exe = f"/usr/bin/ss-server -c {conf} -u"
    else:
        exe = f"/usr/bin/xray run -config {conf}"

    body = f"""[Unit]
Description=uxpserv {inst.name} {tag}
After=network-online.target

[Service]
Type=simple
WorkingDirectory={inst.path}
ExecStart={exe}
Restart=on-failure
RestartSec=2
StandardOutput=append:{inst.path}/log/{tag}.log
StandardError=append:{inst.path}/log/{tag}.log

[Install]
WantedBy=default.target
"""
    (unit_dir / uname).write_text(body, encoding="utf-8")
    _systemctl_user("daemon-reload")
    if up:
        if not conf.is_file():
            raise ValueError(f"missing conf {conf}")
        rc = _systemctl_user("enable", "--now", uname)
    else:
        rc = _systemctl_user("stop", uname)
        _systemctl_user("disable", uname)
        subprocess.call(["bash", "-lc", f"fuser -k {port}/tcp >/dev/null 2>&1 || true"])
    return {
        "ok": rc == 0,
        "mode": "bare",
        "tier": tier,
        "tag": tag,
        "port": port,
        "unit": uname,
        "action": "up" if up else "down",
    }


def _remote_serv_tier(
    inst: Instance,
    tier: int,
    *,
    up: bool,
    host: str,
    user: str | None,
) -> dict[str, Any]:
    from uxp.deploy.ssh import SSHTarget, run_ssh

    spec = _serv_spec(tier)
    port = int(spec["port"])
    tag = str(spec["tag"])
    conf = f"{inst.path}/conf/{spec['conf']}"
    remote = f"{inst.path}"
    if up:
        if spec["kind"] == "ss-server":
            start = f"nohup ss-server -c {conf} -u"
        else:
            start = f"nohup xray run -config {conf}"
        script = (
            f"set -e; cd {remote}; "
            f"fuser -k {port}/tcp 2>/dev/null || true; "
            f"test -f {conf}; "
            f"mkdir -p log; "
            f"{start} >>log/{tag}.log 2>&1 & echo $! >log/{tag}.pid; "
            f"sleep 0.3; kill -0 $(cat log/{tag}.pid)"
        )
    else:
        script = (
            f"cd {remote}; "
            f"pid=$(cat log/{tag}.pid 2>/dev/null || true); "
            f"[ -n \"$pid\" ] && kill \"$pid\" 2>/dev/null || true; "
            f"rm -f log/{tag}.pid; "
            f"fuser -k {port}/tcp 2>/dev/null || true; "
            f"true"
        )
    cp = run_ssh(SSHTarget(host=host, user=user), script)
    return _result(cp, mode="remote", tier=tier, tag=tag, port=port, action="up" if up else "down")


def _result(
    cp: subprocess.CompletedProcess[str],
    *,
    mode: str,
    action: str,
    port: int,
    tag: str | None = None,
    tier: int | None = None,
    router: bool = False,
) -> dict[str, Any]:
    return {
        "ok": cp.returncode == 0,
        "mode": mode,
        "tier": tier,
        "router": router,
        "tag": tag,
        "port": port,
        "action": action,
        "code": cp.returncode,
        "out": ((cp.stdout or "") + (cp.stderr or "")).strip(),
    }
