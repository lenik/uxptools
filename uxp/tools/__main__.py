"""CLI: python -m uxp.tools omega-preview|omega-patch …"""
from __future__ import annotations

import argparse
import json
import sys
import traceback

from uxp.tools.omega_switchy import DEFAULT_BAK_PATH, patch_omega_bak, preview_omega_bak


def _fail(msg: str, *, code: int = 1) -> int:
    print(json.dumps({"ok": False, "error": msg}, ensure_ascii=False), file=sys.stdout)
    return code


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="uxp.tools")
    sub = p.add_subparsers(dest="cmd", required=True)

    prev = sub.add_parser("omega-preview", help="list FixedProfiles in an Omega bak")
    prev.add_argument("--path", default=DEFAULT_BAK_PATH)
    prev.add_argument("--remote", default="")

    patch = sub.add_parser("omega-patch", help="upsert REMOTE-TierN / REMOTE profiles")
    patch.add_argument("--path", default=DEFAULT_BAK_PATH)
    patch.add_argument("--remote", required=True)
    patch.add_argument("--port-base", required=True, help="local PORT_BASE (e.g. 5018)")
    patch.add_argument("--tiers", default="1,2,3,4,5,6,7,8,9,10", help="comma list")
    patch.add_argument("--no-router", action="store_true")

    args = p.parse_args(argv)
    try:
        if args.cmd == "omega-preview":
            print(json.dumps(preview_omega_bak(args.path, remote=args.remote), indent=2))
            return 0
        if args.cmd == "omega-patch":
            tiers = [int(x) for x in str(args.tiers).split(",") if x.strip()]
            out = patch_omega_bak(
                args.path,
                remote=args.remote,
                port_base=args.port_base,
                tiers=tiers,
                include_router=not args.no_router,
            )
            print(json.dumps({**out, "ok": True}, indent=2))
            return 0
    except (ValueError, OSError, json.JSONDecodeError) as e:
        return _fail(str(e))
    except Exception as e:  # noqa: BLE001 — surface unexpected failures to the UI
        return _fail(f"{type(e).__name__}: {e}\n{traceback.format_exc()}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
