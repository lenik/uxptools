"""Locate repo / share / template roots."""
from __future__ import annotations

import os
from pathlib import Path


def find_repo_root(start: Path | None = None) -> Path:
    env = os.environ.get("UXP_REPO") or os.environ.get("REPO")
    if env:
        return Path(env).resolve()
    here = (start or Path(__file__)).resolve()
    for p in [here, *here.parents]:
        if (p / "template" / "uxplocal").is_dir() and (p / "uxp").is_dir():
            return p
        if (p / "pyproject.toml").is_file() and (p / "uxp").is_dir():
            return p
    # installed share layout: /usr/share/uxptools
    share = Path("/usr/share/uxptools")
    if (share / "template" / "uxplocal").is_dir():
        return share
    return Path.cwd()


def find_share_root() -> Path:
    return find_repo_root()


def find_template_root() -> Path:
    override = os.environ.get("UXP_TEMPLATE")
    if override:
        return Path(override).resolve()
    root = find_share_root()
    t = root / "template"
    if t.is_dir():
        return t
    raise FileNotFoundError(f"template/ not found under {root}")
