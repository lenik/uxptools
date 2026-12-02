"""uxpinstall — CLI installer / configurator / uninstaller."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from uxp import INSTANCE_ROOT_DEFAULT
from uxp.core.backup import backup_instance
from uxp.core.instance import Role, list_instances
from uxp.core.suffix import next_suffix
from uxp.lifecycle import ops
from uxp.template.generate import create_instance, regenerate_instance
from uxp.util.envfile import load_env, write_env


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="uxpinstall", description="uxptools CLI installer")
    p.add_argument("--root", default=INSTANCE_ROOT_DEFAULT, help="instance root (default /home/instance)")
    p.add_argument(
        "-u",
        "--uninstall",
        action="store_true",
        help="uninstall mode: default subcommand becomes 'uninstall' for serv",
    )
    # shared deploy/uninstall defaults (also used by uxpsetup)
    p.add_argument("--host", help="SSH host (deploy/uninstall serv)")
    p.add_argument("--port", type=int, help="SSH port")
    p.add_argument("--user", help="SSH user")
    p.add_argument("--password", help="SSH password (session only)")
    p.add_argument("--sudo-password", help="sudo password (session only)")
    p.add_argument("--mode", choices=["docker", "bare", "win32"], help="runtime mode default")
    p.add_argument("--suffix", help="instance suffix default")
    p.add_argument("--keep-files", action="store_true", help="uninstall: stop only, keep instance dir")
    p.add_argument("--no-nft-unload", action="store_true", help="uninstall: do not nftconf unload")

    sub = p.add_subparsers(dest="cmd", required=False)

    sp = sub.add_parser("list", help="list instances")
    sp.add_argument("role", choices=["local", "serv"])
    sp.add_argument("--host", help="list remote via SSH host (serv or win32 local)")

    sp = sub.add_parser("next-suffix")
    sp.add_argument("role", choices=["local", "serv"])
    sp.add_argument("--want")

    sp = sub.add_parser("create")
    sp.add_argument("role", choices=["local", "serv"])
    sp.add_argument("--suffix")
    sp.add_argument("--mode", choices=["docker", "bare", "win32"], default="docker")
    sp.add_argument("--remote", help="uxplocal REMOTE")
    sp.add_argument("--port-base", dest="port_base")
    sp.add_argument("--site", help="uxpserv UXP_SITE")
    sp.add_argument("--no-prepare", action="store_true")

    sp = sub.add_parser("regenerate")
    sp.add_argument("name")
    sp.add_argument("--no-backup", action="store_true")

    sp = sub.add_parser("backup")
    sp.add_argument("name")

    sp = sub.add_parser("config")
    sp.add_argument("action", choices=["get", "set"])
    sp.add_argument("name")
    sp.add_argument("pairs", nargs="*", help="KEY=VAL for set")

    for life in ("prepare", "up", "down", "restart", "status", "logs"):
        sp = sub.add_parser(life)
        sp.add_argument("name")

    sp = sub.add_parser(
        "install",
        help="install OS services (systemd system units / Windows Services; one per tier)",
    )
    sp.add_argument("name")
    sp = sub.add_parser(
        "remove",
        help="remove OS services (systemd system units / Windows Services)",
    )
    sp.add_argument("name")
    sp.add_argument(
        "--keep-running",
        action="store_true",
        help="win32: delete services but leave processes up",
    )
    sp = sub.add_parser("service", help="show OS service state for an instance")
    sp.add_argument("name")

    sp = sub.add_parser("channel", help="start/stop one tier (local SOCKS or server listen) or smart router")
    sp.add_argument("action", choices=["up", "down"])
    sp.add_argument("name", help="uxplocal.N or uxpserv.N")
    sp.add_argument("--tier", type=int, default=None)
    sp.add_argument("--router", action="store_true")
    sp.add_argument("--host", help="SSH host for remote uxpserv channel control")
    sp.add_argument("--user", help="SSH user for remote channel control")

    sp = sub.add_parser("deploy", help="deploy uxpserv|uxplocal|uxp-web to remote")
    sp.add_argument("role", nargs="?", default="serv", choices=["serv", "local", "web"])
    sp.add_argument("--host")
    sp.add_argument("--port", type=int)
    sp.add_argument("--user")
    sp.add_argument("--password")
    sp.add_argument("--sudo-password")
    sp.add_argument("--mode", choices=["docker", "bare", "win32"])
    sp.add_argument("--suffix")
    sp.add_argument("--no-bootstrap", action="store_true")
    sp.add_argument(
        "--build-web",
        action="store_true",
        help="for role=web: run pnpm dist:win before deploy",
    )
    sp.add_argument(
        "--remote-root",
        help="remote instance root (win32 local default C:/home/instance)",
    )
    sp.add_argument(
        "--remote-win32ports",
        default="C:/Program Files/uxptools/runtime/win32",
        help="remote runtime/win32 prefix (UXP_RUNTIME)",
    )

    sp = sub.add_parser("uninstall", help="uninstall uxpserv (docker|bare)")
    sp.add_argument("role", nargs="?", default="serv", choices=["serv"])
    sp.add_argument("--host", help="remote SSH host; omit for local")
    sp.add_argument("--port", type=int)
    sp.add_argument("--user")
    sp.add_argument("--password")
    sp.add_argument("--sudo-password")
    sp.add_argument("--mode", choices=["docker", "bare"])
    sp.add_argument("--suffix", default="1")
    sp.add_argument("--keep-files", action="store_true", help="stop only; do not rm instance dir")
    sp.add_argument("--no-nft-unload", action="store_true")

    sp = sub.add_parser("bootstrap")
    sp.add_argument("role", choices=["serv"])
    sp.add_argument("--host", required=True)
    sp.add_argument("--port", type=int)
    sp.add_argument("--user")
    sp.add_argument("--password")

    sp = sub.add_parser("nft")
    sp.add_argument("action", choices=["generate", "check", "load", "status"])
    sp.add_argument("name")
    sp.add_argument("--force", action="store_true")

    return p


def _path(root: Path, name: str) -> Path:
    p = Path(name)
    if p.is_dir():
        return p.resolve()
    return (root / name).resolve()


def _pick(args, *names, default=None):
    """Prefer subcommand attr, else top-level."""
    for n in names:
        v = getattr(args, n, None)
        if v is not None and v != argparse.SUPPRESS:
            # subparser may leave None; also check string empty
            if v != "":
                return v
    return default


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    root = Path(args.root)

    cmd = args.cmd
    if not cmd:
        cmd = "uninstall" if args.uninstall else None
        if cmd is None:
            build_parser().print_help()
            return 2

    if cmd == "list":
        if getattr(args, "host", None):
            from uxp.deploy.ssh import SSHTarget

            tgt = SSHTarget(
                host=args.host,
                port=_pick(args, "port"),
                user=_pick(args, "user"),
                password=_pick(args, "password"),
            )
            if args.role == "local":
                from uxp.deploy.local_win32 import list_remote_local

                for n in list_remote_local(tgt):
                    print(n)
            else:
                from uxp.deploy.serv import list_remote_serv

                for n in list_remote_serv(tgt):
                    print(n)
            return 0
        for inst in list_instances(args.role, root=root):
            print(f"{inst.name}\tmode={inst.mode}\tpath={inst.path}")
        return 0

    if cmd == "next-suffix":
        print(next_suffix(args.role, root=root, want=args.want))
        return 0

    if cmd == "create":
        env: dict[str, str] = {"MODE": args.mode}
        if args.role == "local":
            if args.remote:
                env["REMOTE"] = args.remote
            if args.port_base:
                env["PORT_BASE"] = args.port_base
            role = Role.LOCAL
        else:
            if args.site:
                env["UXP_SITE"] = args.site
            role = Role.SERV
        inst = create_instance(
            role,
            suffix=args.suffix,
            root=root,
            env=env,
            prepare=not args.no_prepare,
        )
        print(inst.path)
        return 0

    if cmd == "regenerate":
        inst = regenerate_instance(args.name, root=root, backup=not args.no_backup)
        print(inst.path)
        return 0

    if cmd == "backup":
        print(backup_instance(_path(root, args.name), root=root))
        return 0

    if cmd == "config":
        path = _path(root, args.name)
        env_path = path / ".env"
        if args.action == "get":
            data = load_env(env_path)
            if args.pairs:
                for k in args.pairs:
                    print(f"{k}={data.get(k, '')}")
            else:
                for k, v in sorted(data.items()):
                    print(f"{k}={v}")
            return 0
        updates = {}
        for pair in args.pairs:
            if "=" not in pair:
                raise SystemExit(f"expected KEY=VAL, got {pair}")
            k, v = pair.split("=", 1)
            updates[k] = v
        write_env(env_path, updates)
        return 0

    if cmd in ("prepare", "up", "down", "restart", "status", "logs", "install", "remove", "service"):
        path = _path(root, args.name)
        if cmd == "prepare":
            ops.prepare(path)
            return 0
        if cmd == "up":
            return ops.up(path)
        if cmd == "down":
            return ops.down(path)
        if cmd == "restart":
            return ops.restart(path)
        if cmd == "status":
            print(ops.status(path))
            return 0
        if cmd == "logs":
            return ops.logs(path, follow=True)
        if cmd == "service":
            import json

            print(json.dumps(ops.service_state(path), indent=2))
            return 0
        if cmd == "install":
            import json

            out = ops.install_service(path)
            print(json.dumps(out, indent=2))
            return 0 if out.get("ok") else 1
        if cmd == "remove":
            import json

            out = ops.remove_service(path, keep_running=bool(getattr(args, "keep_running", False)))
            print(json.dumps(out, indent=2))
            return 0 if out.get("ok") else 1

    if cmd == "channel":
        import json

        from uxp.lifecycle.channel import channel_down, channel_up

        path = _path(root, args.name)
        try:
            kwargs = {
                "tier": args.tier,
                "router": bool(args.router),
                "host": getattr(args, "host", None),
                "user": getattr(args, "user", None),
            }
            if args.action == "up":
                out = channel_up(path, **kwargs)
            else:
                out = channel_down(path, **kwargs)
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}))
            return 1
        print(json.dumps(out, indent=2))
        return 0 if out.get("ok") else 1

    if cmd == "bootstrap":
        from uxp.deploy.ssh import SSHTarget
        from uxp.deploy.bootstrap import bootstrap_bare_serv

        bootstrap_bare_serv(
            SSHTarget(host=args.host, port=args.port, user=args.user, password=args.password),
        )
        return 0

    if cmd == "deploy":
        from uxp.deploy.ssh import SSHTarget

        host = _pick(args, "host")
        if not host:
            raise SystemExit("deploy requires --host")
        role = getattr(args, "role", None) or "serv"
        tgt = SSHTarget(
            host=host,
            port=_pick(args, "port"),
            user=_pick(args, "user"),
            password=_pick(args, "password"),
            sudo_password=_pick(args, "sudo_password"),
        )
        if role == "local":
            from uxp.deploy.local_win32 import deploy_local_win32

            mode = _pick(args, "mode", default="win32")
            if mode != "win32":
                raise SystemExit("deploy local currently supports --mode win32 only")
            names = deploy_local_win32(
                tgt,
                suffix=_pick(args, "suffix"),
                local_root=root,
                remote_root=_pick(args, "remote_root", default="C:/home/instance"),
                remote_win32ports=_pick(
                    args, "remote_win32ports", default="C:/Program Files/uxptools/runtime/win32"
                ),
                push_ports=not getattr(args, "no_bootstrap", False),
            )
            print("\n".join(names))
            return 0

        if role == "web":
            from uxp.deploy.web_win32 import deploy_web_win32

            path = deploy_web_win32(
                tgt,
                remote_uxp="C:/Program Files/uxptools",
                instance_root=root,
                build=bool(getattr(args, "build_web", False)),
            )
            print(path)
            return 0

        from uxp.deploy.serv import deploy_serv

        name = deploy_serv(
            tgt,
            suffix=_pick(args, "suffix", default="1"),
            mode=_pick(args, "mode", default="bare"),
            local_root=root,
            bootstrap=not getattr(args, "no_bootstrap", False),
        )
        print(name)
        return 0

    if cmd == "uninstall" or (args.uninstall and cmd == "uninstall"):
        from uxp.deploy.ssh import SSHTarget
        from uxp.deploy.uninstall import uninstall_serv

        host = _pick(args, "host")
        suffix = _pick(args, "suffix", default="1")
        name = f"uxpserv.{suffix}" if not str(suffix).startswith("uxpserv.") else str(suffix)
        target = None
        if host:
            target = SSHTarget(
                host=host,
                port=_pick(args, "port"),
                user=_pick(args, "user"),
                password=_pick(args, "password"),
                sudo_password=_pick(args, "sudo_password"),
            )
        try:
            uninstall_serv(
                name=name,
                mode=_pick(args, "mode"),
                root=root,
                target=target,
                remove_files=not getattr(args, "keep_files", False),
                unload_nft=not getattr(args, "no_nft_unload", False),
            )
        except FileNotFoundError as e:
            print(f"uninstall: not found: {e}", file=sys.stderr)
            return 1
        return 0

    if cmd == "nft":
        from uxp import nft

        path = _path(root, args.name)
        if args.action == "generate":
            print(nft.write_nftconf(path))
            return 0
        if args.action == "check":
            print(nft.check(path))
            return 0
        if args.action == "load":
            return nft.load(path, force=args.force)
        if args.action == "status":
            print(nft.show_status(path))
            return 0

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
