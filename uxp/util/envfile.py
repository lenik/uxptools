"""Simple KEY=VALUE .env helpers (no export, keeps comments on rewrite of known keys)."""
from __future__ import annotations

import re
from pathlib import Path
from typing import Mapping


_ASSIGN = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$")


def load_env(path: Path | str) -> dict[str, str]:
    path = Path(path)
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        m = _ASSIGN.match(s)
        if not m:
            continue
        key, val = m.group(1), m.group(2)
        if len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1]
        out[key] = val
    return out


def get_env_value(path: Path | str, key: str, default: str | None = None) -> str | None:
    return load_env(path).get(key, default)


def write_env(path: Path | str, values: Mapping[str, str], *, keep_existing: bool = True) -> None:
    """Write/update KEY=VALUE lines. Preserves unknown lines when keep_existing."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    existing_lines: list[str] = []
    if keep_existing and path.is_file():
        existing_lines = path.read_text(encoding="utf-8", errors="replace").splitlines()

    seen: set[str] = set()
    out_lines: list[str] = []
    for line in existing_lines:
        m = _ASSIGN.match(line.strip()) if line.strip() and not line.strip().startswith("#") else None
        if m and m.group(1) in values:
            key = m.group(1)
            out_lines.append(f"{key}={values[key]}")
            seen.add(key)
        else:
            out_lines.append(line)

    for key, val in values.items():
        if key not in seen:
            out_lines.append(f"{key}={val}")
            seen.add(key)

    text = "\n".join(out_lines).rstrip() + "\n"
    path.write_text(text, encoding="utf-8")
