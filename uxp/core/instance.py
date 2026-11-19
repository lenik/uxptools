"""Instance model for /home/instance/uxplocal.* and uxpserv.*."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any

from uxp import INSTANCE_ROOT_DEFAULT, LOCAL_PREFIX, SERV_PREFIX
from uxp.util.envfile import load_env


class Role(str, Enum):
    LOCAL = "local"
    SERV = "serv"


@dataclass
class Instance:
    path: Path
    role: Role
    suffix: str
    env: dict[str, str] = field(default_factory=dict)
    meta: dict[str, Any] = field(default_factory=dict)

    @property
    def name(self) -> str:
        return self.path.name

    @property
    def mode(self) -> str:
        return (self.env.get("MODE") or self.meta.get("mode") or "docker").lower()

    @property
    def port_base(self) -> str | None:
        return self.env.get("PORT_BASE")

    @property
    def remote(self) -> str | None:
        return self.env.get("REMOTE")

    def socks_ports(self) -> list[int]:
        if not self.port_base:
            return []
        from uxp.tiers import socks_ports

        return socks_ports(self.port_base)

    def router_port(self) -> int | None:
        if self.env.get("UXP_ROUTER_PORT"):
            return int(self.env["UXP_ROUTER_PORT"])
        if self.port_base:
            from uxp.tiers import router_port

            return router_port(self.port_base)
        return None

    def serv_ports(self) -> list[int]:
        from uxp.tiers import all_remote_ports

        return [p for p in all_remote_ports(include_wss_front=False) if p != 443]

    def reload(self) -> None:
        self.env = load_env(self.path / ".env")
        meta_path = self.path / "meta.json"
        if meta_path.is_file():
            self.meta = json.loads(meta_path.read_text(encoding="utf-8"))

    def save_meta(self, **updates: Any) -> None:
        self.meta.update(updates)
        (self.path / "meta.json").write_text(
            json.dumps(self.meta, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def _parse_name(name: str) -> tuple[Role, str] | None:
    if name.startswith(LOCAL_PREFIX):
        return Role.LOCAL, name[len(LOCAL_PREFIX) :]
    if name.startswith(SERV_PREFIX):
        return Role.SERV, name[len(SERV_PREFIX) :]
    return None


def list_instances(
    role: Role | str | None = None,
    *,
    root: Path | str | None = None,
) -> list[Instance]:
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    if not root.is_dir():
        return []
    want: Role | None
    if role is None:
        want = None
    elif isinstance(role, Role):
        want = role
    elif role in ("local", "uxplocal"):
        want = Role.LOCAL
    elif role in ("serv", "uxpserv"):
        want = Role.SERV
    else:
        raise ValueError(f"unknown role: {role}")

    out: list[Instance] = []
    for p in sorted(root.iterdir()):
        if not p.is_dir():
            continue
        parsed = _parse_name(p.name)
        if not parsed:
            continue
        r, suffix = parsed
        if want is not None and r != want:
            continue
        inst = Instance(path=p, role=r, suffix=suffix)
        inst.reload()
        out.append(inst)
    return out


def resolve_instance(
    code_or_dir: str | None = None,
    *,
    role: Role,
    root: Path | str | None = None,
    dir_flag: str | None = None,
) -> Instance:
    """Resolve uxpmon/uxpdiag target.

    - dir_flag (-d/--dir) wins
    - else CODE → /home/instance/{uxplocal|uxpserv}.CODE
    - else if single instance of role, use it; else error
    """
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    if dir_flag:
        path = Path(dir_flag).expanduser().resolve()
        if not path.is_dir():
            raise FileNotFoundError(path)
        parsed = _parse_name(path.name)
        if parsed:
            r, suffix = parsed
        else:
            r, suffix = role, path.name
        inst = Instance(path=path, role=r, suffix=suffix)
        inst.reload()
        return inst

    if code_or_dir:
        # absolute/relative path?
        cand = Path(code_or_dir).expanduser()
        if cand.is_dir() and (cand / ".env").exists():
            parsed = _parse_name(cand.name)
            r, suffix = parsed if parsed else (role, cand.name)
            inst = Instance(path=cand.resolve(), role=r, suffix=suffix)
            inst.reload()
            return inst
        suffix = code_or_dir.lstrip(".")
        prefix = LOCAL_PREFIX if role == Role.LOCAL else SERV_PREFIX
        path = root / f"{prefix}{suffix}".replace("..", ".")
        # fix double prefix if user passed full name
        if code_or_dir.startswith(LOCAL_PREFIX) or code_or_dir.startswith(SERV_PREFIX):
            path = root / code_or_dir
        if not path.is_dir():
            raise FileNotFoundError(path)
        parsed = _parse_name(path.name)
        assert parsed
        r, suffix = parsed
        inst = Instance(path=path, role=r, suffix=suffix)
        inst.reload()
        return inst

    found = list_instances(role, root=root)
    if len(found) == 1:
        return found[0]
    if not found:
        raise FileNotFoundError(f"no {role.value} instances under {root}")
    names = ", ".join(i.name for i in found)
    raise SystemExit(f"multiple instances; pass CODE or -d/--dir. candidates: {names}")
