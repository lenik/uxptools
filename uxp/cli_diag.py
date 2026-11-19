"""uxpdiag — uxpserv diagnose (--tui/--gui auto)."""
from __future__ import annotations

import argparse
import json
import sys

from uxp import INSTANCE_ROOT_DEFAULT, SERV_PREFIX
from uxp.core.instance import Role, resolve_instance
from uxp.report import list_known_remotes, report_remote_serv, report_serv
from uxp.util.ui_mode import choose_ui


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="uxpdiag", description="Diagnose uxpserv instances")
    p.add_argument("code", nargs="?", help="suffix → /home/instance/uxpserv.CODE")
    p.add_argument("-d", "--dir", dest="dir", help="explicit instance directory")
    p.add_argument("--root", default=INSTANCE_ROOT_DEFAULT)
    p.add_argument("--host", help="SSH host for remote diagnose")
    p.add_argument("--user")
    p.add_argument("--port", type=int)
    p.add_argument("--password")
    p.add_argument("--tui", action="store_true")
    p.add_argument("--gui", action="store_true")
    p.add_argument("--json", action="store_true")
    p.add_argument("--list-remotes", action="store_true", help="list remotes found in local instance dirs")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.tui and args.gui:
        print("choose only one of --tui/--gui", file=sys.stderr)
        return 2
    forced = "tui" if args.tui else ("gui" if args.gui else None)

    if args.list_remotes:
        data = list_known_remotes(root=args.root)
        if args.json:
            print(json.dumps(data, indent=2))
        else:
            for r in data:
                print(f"{r['host']}\tip={r.get('ip') or '-'}\tserv={r.get('suggested_serv')}\tsources={len(r.get('sources') or [])}")
        return 0

    if args.host:
        from uxp.deploy.ssh import SSHTarget

        code = args.code or "1"
        remote_path = args.dir or f"{args.root}/{SERV_PREFIX}{code.lstrip('.')}"
        if args.code and args.code.startswith(SERV_PREFIX):
            remote_path = f"{args.root}/{args.code}"
        data = report_remote_serv(
            SSHTarget(host=args.host, port=args.port, user=args.user, password=args.password),
            remote_path,
        )
        if args.json:
            print(json.dumps(data, indent=2))
            return 0
        # verbose text from structured report
        print(data.get("health", {}).get("headline", ""))
        for sec in data.get("sections") or []:
            print(f"=== {sec['title']} ===")
            print(sec.get("body") or "")
        return data.get("rc", 0) or 0

    inst = resolve_instance(args.code, role=Role.SERV, root=args.root, dir_flag=args.dir)
    if args.json:
        print(json.dumps(report_serv(inst), indent=2))
        return 0

    ui = choose_ui(forced)
    if ui == "gui":
        from uxp.ui_gui.diag import run_diag_gui

        return run_diag_gui(inst, root=args.root)
    from uxp.ui_tui.diag import run_diag_tui

    return run_diag_tui(inst, root=args.root)


if __name__ == "__main__":
    raise SystemExit(main())
