"""Generate /home/instance/{uxplocal,uxpserv}.* from template/."""
from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

from uxp import INSTANCE_ROOT_DEFAULT, LOCAL_PREFIX, SERV_PREFIX
from uxp.core.backup import backup_instance
from uxp.core.instance import Instance, Role
from uxp.core.suffix import next_suffix, validate_suffix
from uxp.util.envfile import write_env
from uxp.util.paths import find_repo_root, find_template_root


def _copy_template(role: Role, dest: Path) -> None:
    tpl_root = find_template_root()
    src = tpl_root / ("uxplocal" if role == Role.LOCAL else "uxpserv")
    if not src.is_dir():
        raise FileNotFoundError(src)
    if dest.exists():
        raise FileExistsError(dest)
    shutil.copytree(
        src,
        dest,
        ignore=shutil.ignore_patterns("log/*", "*.pyc", "__pycache__", ".env"),
        dirs_exist_ok=False,
    )
    (dest / "log").mkdir(parents=True, exist_ok=True)
    if role == Role.LOCAL:
        (dest / "log" / "proxy-router").mkdir(parents=True, exist_ok=True)


def _default_env(role: Role, suffix: str, overrides: Mapping[str, str]) -> dict[str, str]:
    name = f"{LOCAL_PREFIX if role == Role.LOCAL else SERV_PREFIX}{suffix}"
    repo = str(find_repo_root())
    if role == Role.LOCAL:
        base = {
            "MODE": "docker",
            "REMOTE": "kr1",
            "PORT_BASE": "5018",
            "UXP_ROUTER_ENABLE": "1",
            "CONTAINER_NAME": name,
            "IMAGE": "uxplocal:1.0",
            "REGISTRY": "115.230.127.131:2828",
            "BASE_IMAGE": "b4f-debian:bookworm",
            "NETWORK_MODE": "host",
            "REPO": repo,
        }
    else:
        base = {
            "MODE": "docker",
            "UXP_SITE": "acquisync.com",
            "IMAGE": "uxpserv:1.0",
            "REGISTRY": "115.230.127.131:2828",
            "BASE_IMAGE": "b4f-debian:bookworm",
            "NETWORK_MODE": "host",
            "CONTAINER_NAME": name,
            "REPO": repo,
        }
    base.update({k: str(v) for k, v in overrides.items() if v is not None})
    base["CONTAINER_NAME"] = name
    return base


def create_instance(
    role: Role | str,
    *,
    suffix: str | None = None,
    root: Path | str | None = None,
    env: Mapping[str, str] | None = None,
    prepare: bool = True,
) -> Instance:
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    root.mkdir(parents=True, exist_ok=True)
    r = Role.LOCAL if role in (Role.LOCAL, "local", "uxplocal") else Role.SERV
    s = next_suffix("local" if r == Role.LOCAL else "serv", root=root, want=suffix)
    prefix = LOCAL_PREFIX if r == Role.LOCAL else SERV_PREFIX
    dest = root / f"{prefix}{s}"
    _copy_template(r, dest)

    values = _default_env(r, s, env or {})
    # Prefer env.example as base file
    example = dest / "env.example"
    if example.is_file():
        shutil.copy(example, dest / ".env")
    write_env(dest / ".env", values, keep_existing=True)

    meta = {
        "role": r.value,
        "suffix": s,
        "mode": values.get("MODE", "docker"),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "generator": "uxptools",
    }
    (dest / "meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    (dest / "TARGET").write_text(
        f"ROLE={r.value}\nSUFFIX={s}\nMODE={values.get('MODE', 'docker')}\n",
        encoding="utf-8",
    )

    _patch_compose_project(dest, s, role=r)

    inst = Instance(path=dest, role=r, suffix=s)
    inst.reload()
    if prepare:
        from uxp.lifecycle.ops import prepare as do_prepare

        do_prepare(inst)
    return inst


def regenerate_instance(
    name_or_path: str | Path,
    *,
    root: Path | str | None = None,
    env_overrides: Mapping[str, str] | None = None,
    backup: bool = True,
) -> Instance:
    """Backup existing tree, recreate from template keeping .env + conf/tiers + reality."""
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    path = Path(name_or_path)
    if not path.is_absolute() and not path.exists():
        path = root / str(name_or_path)
    path = path.resolve()
    if not path.is_dir():
        raise FileNotFoundError(path)

    if path.name.startswith(LOCAL_PREFIX):
        role, suffix = Role.LOCAL, path.name[len(LOCAL_PREFIX) :]
    elif path.name.startswith(SERV_PREFIX):
        role, suffix = Role.SERV, path.name[len(SERV_PREFIX) :]
    else:
        raise ValueError(f"not an uxp instance dir: {path}")

    # Preserve user data
    old_env = path / ".env"
    old_env_text = old_env.read_text(encoding="utf-8") if old_env.is_file() else ""
    tiers = path / "conf" / "tiers"
    tiers_backup = None
    if tiers.is_dir():
        tiers_backup = path.parent / f".uxp-tiers-tmp-{path.name}"
        if tiers_backup.exists():
            shutil.rmtree(tiers_backup)
        shutil.copytree(tiers, tiers_backup)

    reality_files: dict[str, str] = {}
    for rel in ("conf/reality-client.json.in", "conf/reality-server.json", "conf/nftconf.conf"):
        fp = path / rel
        if fp.is_file():
            reality_files[rel] = fp.read_text(encoding="utf-8")

    meta_path = path / "meta.json"
    old_meta: dict[str, Any] = {}
    if meta_path.is_file():
        old_meta = json.loads(meta_path.read_text(encoding="utf-8"))

    if backup:
        backup_instance(path, root=root)

    shutil.rmtree(path)
    _copy_template(role, path)

    if old_env_text:
        (path / ".env").write_text(old_env_text, encoding="utf-8")
    else:
        example = path / "env.example"
        if example.is_file():
            shutil.copy(example, path / ".env")

    if env_overrides:
        write_env(path / ".env", {k: str(v) for k, v in env_overrides.items()})

    write_env(
        path / ".env",
        {
            "CONTAINER_NAME": path.name,
            "REPO": str(find_repo_root()),
        },
    )

    if tiers_backup and tiers_backup.is_dir():
        dest_tiers = path / "conf" / "tiers"
        if dest_tiers.exists():
            shutil.rmtree(dest_tiers)
        shutil.copytree(tiers_backup, dest_tiers)
        shutil.rmtree(tiers_backup)

    for rel, text in reality_files.items():
        fp = path / rel
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_text(text, encoding="utf-8")

    old_meta.update(
        {
            "role": role.value,
            "suffix": suffix,
            "regenerated_at": datetime.now(timezone.utc).isoformat(),
            "generator": "uxptools",
        }
    )
    (path / "meta.json").write_text(json.dumps(old_meta, indent=2) + "\n", encoding="utf-8")
    _patch_compose_project(path, suffix, role=role)

    inst = Instance(path=path, role=role, suffix=suffix)
    inst.reload()
    from uxp.lifecycle.ops import prepare as do_prepare

    do_prepare(inst)
    return inst


def _patch_compose_project(dest: Path, suffix: str, *, role: Role = Role.LOCAL) -> None:
    safe = "".join(c if c.isalnum() else "" for c in suffix) or "x"
    prefix = "uxplocal" if role == Role.LOCAL else "uxpserv"
    project = f"{prefix}{safe}"
    files = (
        ("docker-compose.yml", "docker-compose.bridge.yml")
        if role == Role.LOCAL
        else ("docker-compose.yml",)
    )
    for name in files:
        fp = dest / name
        if not fp.is_file():
            continue
        text = fp.read_text(encoding="utf-8")
        lines = text.splitlines()
        if lines and lines[0].startswith("name:"):
            lines[0] = f"name: {project}"
            text = "\n".join(lines)
        text = text.replace("__COMPOSE_PROJECT__", project)
        fp.write_text(text.rstrip() + "\n", encoding="utf-8")
