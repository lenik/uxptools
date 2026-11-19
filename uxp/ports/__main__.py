"""CLI: python -m uxp.ports {get|set-server|set-local}"""
from __future__ import annotations

import argparse
import json
import sys

from uxp import INSTANCE_ROOT_DEFAULT
from uxp.ports.catalog import get_port_config, set_local_port_base, set_server_tier_port


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="uxp.ports")
    p.add_argument("--root", default=INSTANCE_ROOT_DEFAULT)
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("get", help="print full port config as JSON")

    s = sub.add_parser("set-server", help="set server tier listen port (syncs live instances)")
    s.add_argument("tier", type=int)
    s.add_argument("--port", type=int, required=True, help="remote listen / public port")
    s.add_argument("--backend-port", type=int, default=None, help="tier4 backend only")
    s.add_argument("--no-sync", action="store_true", help="only write uxp-ports.json")
    s.add_argument(
        "--sync-template",
        action="store_true",
        help="also rewrite repo template/ (off by default)",
    )

    loc = sub.add_parser("set-local", help="set PORT_BASE for a uxplocal instance")
    loc.add_argument("name")
    loc.add_argument("--port-base", type=int, required=True)
    loc.add_argument("--no-prepare", action="store_true")

    args = p.parse_args(argv)
    if args.cmd == "get":
        print(json.dumps(get_port_config(root=args.root), indent=2))
        return 0
    if args.cmd == "set-server":
        out = set_server_tier_port(
            args.tier,
            remote_port=args.port,
            backend_port=args.backend_port,
            root=args.root,
            sync_locals=not args.no_sync,
            sync_template=bool(args.sync_template),
        )
        print(json.dumps(out, indent=2))
        return 0
    if args.cmd == "set-local":
        out = set_local_port_base(
            args.name,
            args.port_base,
            root=args.root,
            prepare=not args.no_prepare,
        )
        print(json.dumps(out, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
