"""Backup instance trees under /home/instance/backup/."""
from __future__ import annotations

import shutil
from datetime import datetime, timezone
from pathlib import Path

from uxp import BACKUP_DIR_NAME, INSTANCE_ROOT_DEFAULT


def backup_instance(path: Path | str, *, root: Path | str | None = None) -> Path:
    path = Path(path).resolve()
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    bak_root = root / BACKUP_DIR_NAME
    bak_root.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dest = bak_root / f"{ts}-{path.name}"
    if dest.exists():
        dest = bak_root / f"{ts}-{path.name}-{os_getpid()}"
    shutil.copytree(path, dest, symlinks=True, dirs_exist_ok=False)
    return dest


def os_getpid() -> int:
    import os

    return os.getpid()
