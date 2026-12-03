"""uxpmon — local uxplocal monitor (--tui/--gui auto)."""
from __future__ import annotations

import argparse
import json
import sys

from uxp import INSTANCE_ROOT_DEFAULT
from uxp.core.instance import Role, resolve_instance
from uxp.report import print_stream_report_local, report_all_local, report_local
from uxp.util.ui_mode import choose_ui


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="uxpmon", description="Monitor local uxplocal instances")
    p.add_argument("code", nargs="?", help="suffix → /home/instance/uxplocal.CODE")
    p.add_argument("-d", "--dir", dest="dir", help="explicit instance directory")
    p.add_argument("--root", default=INSTANCE_ROOT_DEFAULT)
    p.add_argument("--tui", action="store_true")
    p.add_argument("--gui", action="store_true")
    p.add_argument("--json", action="store_true", help="print structured report JSON and exit")
    p.add_argument(
        "--stream",
        action="store_true",
        help="NDJSON progressive report (meta/channel/router/done) for one instance",
    )
    p.add_argument("--all", action="store_true", help="report all local instances")
    p.add_argument("--no-probe", action="store_true", help="skip connect latency probe in JSON")
    p.add_argument("--up", action="store_true")
    p.add_argument("--down", action="store_true")
    p.add_argument("--restart", action="store_true")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.tui and args.gui:
        print("choose only one of --tui/--gui", file=sys.stderr)
        return 2
    forced = "tui" if args.tui else ("gui" if args.gui else None)

    if args.json and (args.all or (not args.code and not args.dir)):
        print(json.dumps(report_all_local(root=args.root, probe=not args.no_probe), indent=2))
        return 0

    inst = None
    if args.code or args.dir:
        inst = resolve_instance(args.code, role=Role.LOCAL, root=args.root, dir_flag=args.dir)

    if inst and (args.up or args.down or args.restart):
        from uxp.lifecycle import ops

        if args.up:
            return ops.up(inst)
        if args.down:
            return ops.down(inst)
        if args.restart:
            return ops.restart(inst)

    if args.stream:
        if not inst:
            print("uxpmon --stream needs CODE or --dir", file=sys.stderr)
            return 2
        print_stream_report_local(inst, probe=not args.no_probe)
        return 0

    if args.json:
        if not inst:
            print(json.dumps(report_all_local(root=args.root, probe=not args.no_probe), indent=2))
            return 0
        print(json.dumps(report_local(inst, probe=not args.no_probe), indent=2))
        return 0

    ui = choose_ui(forced)
    if ui == "gui":
        from uxp.ui_gui.mon import run_mon_gui

        return run_mon_gui(inst, root=args.root)
    from uxp.ui_tui.mon import run_mon_tui

    return run_mon_tui(inst, root=args.root)


if __name__ == "__main__":
    raise SystemExit(main())
