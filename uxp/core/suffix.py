"""Instance suffix allocation (.1, .2, or alnum)."""
from __future__ import annotations

import re
from pathlib import Path

from uxp import INSTANCE_ROOT_DEFAULT, LOCAL_PREFIX, SERV_PREFIX

_SUFFIX_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")


def validate_suffix(suffix: str) -> str:
    s = suffix.strip()
    if s.startswith("."):
        s = s[1:]
    if not s or not _SUFFIX_RE.match(s):
        raise ValueError(f"invalid suffix: {suffix!r} (use digits or alnum)")
    return s


def _existing_suffixes(root: Path, prefix: str) -> set[str]:
    out: set[str] = set()
    if not root.is_dir():
        return out
    for p in root.iterdir():
        if p.name.startswith(prefix):
            out.add(p.name[len(prefix) :])
    return out


def next_suffix(
    role: str,
    *,
    root: Path | str | None = None,
    want: str | None = None,
) -> str:
    """Return next available suffix. role is 'local'|'serv'|uxplocal|uxpserv."""
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    if role in ("local", "uxplocal", LOCAL_PREFIX.rstrip(".")):
        prefix = LOCAL_PREFIX
    elif role in ("serv", "uxpserv", SERV_PREFIX.rstrip(".")):
        prefix = SERV_PREFIX
    else:
        raise ValueError(f"unknown role: {role}")

    existing = _existing_suffixes(root, prefix)
    if want is not None:
        s = validate_suffix(want)
        if s in existing:
            raise FileExistsError(f"{prefix}{s} already exists under {root}")
        return s

    n = 1
    while str(n) in existing:
        n += 1
    return str(n)
