"""Patch ZeroOmega / SwitchyOmega options.bak with uxp local SOCKS profiles."""
from __future__ import annotations

import json
import secrets
import time
from pathlib import Path
from typing import Any

from uxp.tiers import TIER_COUNT, TIER_META, local_port, router_port

DEFAULT_BAK_PATH = "/tmp/OmegaOptions.bak"

_DEFAULT_BYPASS = [
    {"conditionType": "BypassCondition", "pattern": "127.0.0.1"},
    {"conditionType": "BypassCondition", "pattern": "[::1]"},
    {"conditionType": "BypassCondition", "pattern": "localhost"},
]

_ROUTER_COLOR = "#99dd99"


def profile_name_tier(remote: str, tier: int) -> str:
    return f"{remote}-Tier{int(tier)}"


def profile_name_router(remote: str) -> str:
    return str(remote)


def _revision() -> str:
    return f"{int(time.time()):x}{secrets.token_hex(2)}"[:11]


def _fixed_profile(*, name: str, port: int, color: str) -> dict[str, Any]:
    return {
        "bypassList": [dict(x) for x in _DEFAULT_BYPASS],
        "color": color,
        "fallbackProxy": {"host": "127.0.0.1", "port": int(port), "scheme": "socks5"},
        "name": name,
        "profileType": "FixedProfile",
        "revision": _revision(),
    }


def _load_bak(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {"schemaVersion": 2}
    raw = path.read_text(encoding="utf-8", errors="replace").strip()
    if not raw:
        return {"schemaVersion": 2}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise ValueError(f"invalid Omega bak JSON in {path}: {e}") from e
    if not isinstance(data, dict):
        raise ValueError("Omega bak must be a JSON object")
    data.setdefault("schemaVersion", 2)
    return data


def preview_omega_bak(
    path: str | Path,
    *,
    remote: str,
) -> dict[str, Any]:
    """Summarize existing FixedProfiles related to remote (and all fixed names)."""
    p = Path(path)
    data = _load_bak(p)
    remote = (remote or "").strip()
    fixed = []
    related = []
    for key, val in data.items():
        if not isinstance(val, dict) or val.get("profileType") != "FixedProfile":
            continue
        name = val.get("name") or key.lstrip("+")
        proxy = val.get("fallbackProxy") or {}
        row = {
            "key": key,
            "name": name,
            "port": proxy.get("port"),
            "scheme": proxy.get("scheme"),
            "host": proxy.get("host"),
            "color": val.get("color"),
        }
        fixed.append(row)
        if remote and (
            name == remote
            or name.startswith(f"{remote}-")
            or name.startswith(f"{remote}_")
        ):
            related.append(row)
    return {
        "path": str(p),
        "exists": p.is_file(),
        "schema_version": data.get("schemaVersion"),
        "fixed_profiles": sorted(fixed, key=lambda r: str(r["name"])),
        "related": sorted(related, key=lambda r: str(r["name"])),
        "remote": remote or None,
    }


def patch_omega_bak(
    path: str | Path,
    *,
    remote: str,
    port_base: str | int,
    tiers: list[int] | None = None,
    include_router: bool = True,
) -> dict[str, Any]:
    """Upsert FixedProfiles for checked tiers / smart router into the bak file.

    Profile names:
      - ``{REMOTE}-Tier{N}`` → SOCKS ``PORT_BASE*10+N``
      - ``{REMOTE}`` → smart router ``PORT_BASE*10`` (when include_router)
    """
    remote = (remote or "").strip()
    if not remote:
        raise ValueError("remote required")
    try:
        pb = int(port_base)
    except (TypeError, ValueError) as e:
        raise ValueError(f"port_base must be an integer, got {port_base!r}") from e
    if pb <= 0:
        raise ValueError(f"port_base must be > 0, got {pb}")
    try:
        tiers = [int(t) for t in (tiers or [])]
    except (TypeError, ValueError) as e:
        raise ValueError(f"tiers must be integers, got {tiers!r}") from e
    for t in tiers:
        if t < 1 or t > TIER_COUNT:
            raise ValueError(f"tier must be 1..{TIER_COUNT}, got {t}")

    p = Path(path).expanduser()
    if p.exists() and p.is_dir():
        raise ValueError(f"path is a directory: {p}")
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
    except OSError as e:
        raise ValueError(f"cannot create parent dir for {p}: {e}") from e
    data = _load_bak(p)
    written: list[dict[str, Any]] = []

    for t in sorted(set(tiers)):
        name = profile_name_tier(remote, t)
        meta = TIER_META.get(t) or {}
        color = str(meta.get("color") or "#99ccee")
        port = local_port(pb, t)
        profile = _fixed_profile(name=name, port=port, color=color)
        data[f"+{name}"] = profile
        written.append(
            {
                "name": name,
                "kind": f"tier{t}",
                "tier": t,
                "port": port,
                "color": color,
                "label": meta.get("label"),
            }
        )

    if include_router:
        name = profile_name_router(remote)
        port = router_port(pb)
        profile = _fixed_profile(name=name, port=port, color=_ROUTER_COLOR)
        data[f"+{name}"] = profile
        written.append(
            {
                "name": name,
                "kind": "router",
                "tier": None,
                "port": port,
                "color": _ROUTER_COLOR,
                "label": "smart router",
            }
        )

    if not written:
        raise ValueError("select at least one tier or the smart router")

    p.write_text(json.dumps(data, indent=4, ensure_ascii=False) + "\n", encoding="utf-8")
    return {
        "path": str(p),
        "remote": remote,
        "port_base": str(pb),
        "router_port": router_port(pb),
        "written": written,
        "ok": True,
    }
