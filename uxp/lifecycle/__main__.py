"""python -m uxp.lifecycle prepare|up|down|status DIR"""
from __future__ import annotations

import sys

from uxp.lifecycle import ops


def main(argv: list[str] | None = None) -> int:
    argv = list(argv or sys.argv[1:])
    if len(argv) < 2:
        print("usage: python -m uxp.lifecycle prepare|up|down|restart|status|logs DIR", file=sys.stderr)
        return 2
    cmd, path = argv[0], argv[1]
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
    print(f"unknown: {cmd}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
