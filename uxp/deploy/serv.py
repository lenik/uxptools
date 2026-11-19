"""Deploy uxpserv to a remote host via SSH."""
from __future__ import annotations

from pathlib import Path

from uxp import INSTANCE_ROOT_DEFAULT, SERV_PREFIX
from uxp.core.instance import Role
from uxp.core.suffix import next_suffix
from uxp.deploy.bootstrap import bootstrap_bare_serv
from uxp.deploy.ssh import SSHTarget, run_ssh, rsync_to
from uxp.lifecycle.ops import prepare
from uxp.template.generate import create_instance
from uxp.util.envfile import write_env


def list_remote_serv(target: SSHTarget, *, root: str = INSTANCE_ROOT_DEFAULT) -> list[str]:
    cp = run_ssh(target, f"ls -1d {root}/{SERV_PREFIX}* 2>/dev/null || true")
    lines = [ln.strip() for ln in (cp.stdout or "").splitlines() if ln.strip()]
    return [Path(x).name for x in lines]


def deploy_serv(
    target: SSHTarget,
    *,
    suffix: str | None = None,
    mode: str = "bare",
    local_root: Path | str | None = None,
    remote_root: str = INSTANCE_ROOT_DEFAULT,
    env: dict[str, str] | None = None,
    bootstrap: bool = True,
) -> str:
    """Stage local instance, optionally bootstrap remote, rsync, remote make up."""
    local_root = Path(local_root or INSTANCE_ROOT_DEFAULT)
    overrides = {"MODE": mode, **(env or {})}

    if bootstrap and mode == "bare":
        bootstrap_bare_serv(target, remote_root=remote_root)

    if suffix is not None:
        from uxp.core.suffix import validate_suffix

        s = validate_suffix(suffix)
    else:
        s = next_suffix("serv", root=local_root)
    name = f"{SERV_PREFIX}{s}"
    local_path = local_root / name
    if not local_path.is_dir():
        create_instance(Role.SERV, suffix=s, root=local_root, env=overrides, prepare=True)
    else:
        write_env(local_path / ".env", overrides)
        # Upgrade path: refresh conf/tiers + runtime files from current template
        _refresh_serv_from_template(local_path)
        prepare(local_path)
        _ensure_serv_runtime_files(local_path)

    remote_path = f"{remote_root.rstrip('/')}/{name}"
    run_ssh(
        target,
        f"mkdir -p {remote_root} 2>/dev/null || sudo mkdir -p {remote_root}; "
        f"test -w {remote_root} || sudo chown $(id -un):$(id -gn) {remote_root}",
    )
    # --delete drops stale ss-*.json / old tier envs from prior layouts
    rc = rsync_to(target, local_path, remote_path, delete=True)
    if rc != 0:
        raise RuntimeError(f"rsync failed rc={rc}")

    # force MODE on remote and run up
    mode_q = mode.replace("'", "")
    # When switching to bare, stop any leftover docker container of the same name
    stop_docker = ""
    if mode == "bare":
        stop_docker = (
            "docker stop uxpserv 2>/dev/null || true; "
            "docker rm uxpserv 2>/dev/null || true; "
            f"docker stop {name} 2>/dev/null || true; "
            f"docker rm {name} 2>/dev/null || true; "
        )
    up_cmd = (
        f"cd {remote_path} && "
        f"grep -q '^MODE=' .env && sed -i 's/^MODE=.*/MODE={mode_q}/' .env || echo MODE={mode_q} >>.env; "
        f"chmod +x systemd/bare-up.sh systemd/bare-down.sh 2>/dev/null || true; "
        f"{stop_docker}"
        f"make up"
    )
    cp = run_ssh(target, up_cmd)
    out = (cp.stdout or "") + (cp.stderr or "")
    if cp.returncode != 0:
        raise RuntimeError(f"remote make up failed:\n{out}")
    print(out)
    return name


def _refresh_serv_from_template(local_path: Path) -> None:
    """Copy current template conf/tiers + xray extras; keep .env and reality keys."""
    import shutil

    from uxp.util.paths import find_template_root

    tpl = find_template_root() / "uxpserv"
    if not tpl.is_dir():
        return
    # tiers (port layout)
    src_tiers = tpl / "conf" / "tiers"
    dst_tiers = local_path / "conf" / "tiers"
    if src_tiers.is_dir():
        if dst_tiers.exists():
            shutil.rmtree(dst_tiers)
        shutil.copytree(src_tiers, dst_tiers)
    for name in ("xray-extra-server.json",):
        src = tpl / "conf" / name
        if src.is_file():
            shutil.copy2(src, local_path / "conf" / name)
    # reality: seed if missing; else refresh listen port while keeping live keys
    reality_src = tpl / "conf" / "reality-server.json"
    reality_dst = local_path / "conf" / "reality-server.json"
    if reality_src.is_file() and not reality_dst.is_file():
        shutil.copy2(reality_src, reality_dst)
    elif reality_src.is_file() and reality_dst.is_file():
        _merge_reality_port(reality_src, reality_dst)
    for name in ("Makefile", "docker-compose.yml"):
        src = tpl / name
        if src.is_file():
            shutil.copy2(src, local_path / name)
    # bare scripts
    src_sys = tpl / "systemd"
    dst_sys = local_path / "systemd"
    if src_sys.is_dir():
        dst_sys.mkdir(parents=True, exist_ok=True)
        for src in src_sys.iterdir():
            if src.is_file():
                shutil.copy2(src, dst_sys / src.name)
                if src.name.endswith(".sh"):
                    (dst_sys / src.name).chmod(0o755)


def _merge_reality_port(src: Path, dst: Path) -> None:
    """Copy template listen port into live reality-server.json; keep keys/clients."""
    import json

    try:
        live = json.loads(dst.read_text(encoding="utf-8"))
        tpl = json.loads(src.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return
    tpl_inbounds = tpl.get("inbounds") or []
    live_inbounds = live.get("inbounds") or []
    if not tpl_inbounds or not live_inbounds:
        return
    port = tpl_inbounds[0].get("port")
    if port and live_inbounds[0].get("port") != port:
        live_inbounds[0]["port"] = port
        dst.write_text(json.dumps(live, indent=2) + "\n", encoding="utf-8")


def _ensure_serv_runtime_files(local_path: Path) -> None:
    from uxp.nft.generate import write_nftconf
    from uxp.util.paths import find_template_root
    import shutil
    import subprocess

    nft = local_path / "conf" / "nftconf.conf"
    if not nft.is_file():
        write_nftconf(local_path)

    tpl = find_template_root() / "uxpserv" / "systemd"
    dest = local_path / "systemd"
    dest.mkdir(parents=True, exist_ok=True)
    for name in ("bare-up.sh", "bare-down.sh"):
        src = tpl / name
        if src.is_file():
            shutil.copy2(src, dest / name)
            (dest / name).chmod(0o755)

    # Seed Trojan TLS material so rsync --delete does not wipe remote-only certs
    certs = local_path / "conf" / "certs"
    certs.mkdir(parents=True, exist_ok=True)
    crt, key = certs / "trojan.crt", certs / "trojan.key"
    if not crt.is_file() or not key.is_file():
        subprocess.call(
            [
                "openssl",
                "req",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-days",
                "3650",
                "-keyout",
                str(key),
                "-out",
                str(crt),
                "-subj",
                "/CN=acquisync.com",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
