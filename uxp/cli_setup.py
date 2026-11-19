"""uxpsetup — GUI installer; -b/--batch behaves like uxpinstall."""
from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass, field


@dataclass
class SetupDefaults:
    host: str | None = None
    port: int | None = None
    user: str | None = None
    password: str | None = None
    sudo_password: str | None = None
    mode: str = "bare"
    suffix: str = "1"
    uninstall_mode: bool = False
    root: str = "/home/instance"
    extra: dict = field(default_factory=dict)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="uxpsetup",
        description="uxptools GUI setup (or batch → uxpinstall)",
    )
    p.add_argument("-g", "--gui", action="store_true", default=True, help="start GUI (default)")
    p.add_argument(
        "-b",
        "--batch",
        nargs=argparse.REMAINDER,
        help="batch mode: remaining args passed to uxpinstall",
    )
    p.add_argument(
        "-u",
        "--uninstall",
        action="store_true",
        help="GUI defaults to uninstall mode (or with -b, uxpinstall -u)",
    )
    # same knobs as uxpinstall deploy/uninstall — seed GUI defaults
    p.add_argument("--root", default="/home/instance")
    p.add_argument("--host", help="default SSH host")
    p.add_argument("--port", type=int, help="default SSH port")
    p.add_argument("--user", help="default SSH user")
    p.add_argument("--password", help="SSH password (session)")
    p.add_argument("--sudo-password", help="sudo password (session)")
    p.add_argument("--mode", choices=["docker", "bare"], default="bare")
    p.add_argument("--suffix", default="1")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if args.batch is not None:
        from uxp.cli_install import main as install_main

        batch = list(args.batch)
        if batch and batch[0] == "--":
            batch = batch[1:]
        # prepend global flags that uxpinstall understands
        prefix: list[str] = []
        if args.uninstall:
            prefix.append("-u")
        if args.root:
            prefix += ["--root", args.root]
        if args.host:
            prefix += ["--host", args.host]
        if args.port:
            prefix += ["--port", str(args.port)]
        if args.user:
            prefix += ["--user", args.user]
        if args.password:
            prefix += ["--password", args.password]
        if args.sudo_password:
            prefix += ["--sudo-password", args.sudo_password]
        if args.mode:
            prefix += ["--mode", args.mode]
        if args.suffix:
            prefix += ["--suffix", args.suffix]
        # if -u and no subcommand, uxpinstall treats as uninstall
        return install_main(prefix + batch)

    defaults = SetupDefaults(
        host=args.host,
        port=args.port,
        user=args.user,
        password=args.password,
        sudo_password=args.sudo_password,
        mode=args.mode or "bare",
        suffix=args.suffix or "1",
        uninstall_mode=bool(args.uninstall),
        root=args.root,
    )
    from uxp.ui_gui.setup_app import run_setup_gui

    return run_setup_gui(defaults=defaults)


if __name__ == "__main__":
    raise SystemExit(main())
