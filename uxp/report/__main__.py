"""python -m uxp.report local|serv|remotes [CODE] [--json]"""
from __future__ import annotations

import argparse
import json
import sys

from uxp import INSTANCE_ROOT_DEFAULT
from uxp.core.instance import Role, resolve_instance
from uxp.report import (
    list_known_remotes,
    list_locals_summary,
    report_all_local,
    report_local,
    report_remote_serv,
    report_serv,
)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="uxp.report")
    p.add_argument("kind", choices=["local", "locals", "serv", "remotes"])
    p.add_argument("code", nargs="?")
    p.add_argument("-d", "--dir")
    p.add_argument("--root", default=INSTANCE_ROOT_DEFAULT)
    p.add_argument("--host", help="serv remote SSH host")
    p.add_argument("--user")
    p.add_argument("--no-probe", action="store_true")
    args = p.parse_args(argv)

    if args.kind == "remotes":
        print(json.dumps(list_known_remotes(root=args.root), indent=2))
        return 0

    if args.kind == "locals":
        print(json.dumps(list_locals_summary(root=args.root), indent=2))
        return 0

    if args.kind == "local":
        if args.code or args.dir:
            inst = resolve_instance(args.code, role=Role.LOCAL, root=args.root, dir_flag=args.dir)
            data = report_local(inst, probe=not args.no_probe)
        else:
            data = report_all_local(root=args.root, probe=not args.no_probe)
        print(json.dumps(data, indent=2))
        return 0

    # serv
    if args.host:
        from uxp import SERV_PREFIX
        from uxp.deploy.ssh import SSHTarget

        code = args.code or "1"
        remote_path = args.dir or f"{args.root}/{SERV_PREFIX}{code.lstrip('.')}"
        data = report_remote_serv(
            SSHTarget(host=args.host, user=args.user),
            remote_path,
        )
    else:
        inst = resolve_instance(args.code, role=Role.SERV, root=args.root, dir_flag=args.dir)
        data = report_serv(inst)
    print(json.dumps(data, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
