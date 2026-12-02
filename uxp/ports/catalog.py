"""Read/write port configuration; syncing server ports into local tier envs."""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any

from uxp import INSTANCE_ROOT_DEFAULT, LOCAL_PREFIX, SERV_PREFIX
from uxp.tiers import TIER_COUNT, TIER_META, local_port, remote_port_for, router_port
from uxp.util.envfile import load_env, write_env
from uxp.util.paths import find_template_root


PORTS_FILE = "uxp-ports.json"


def _ports_path(root: Path | str | None = None) -> Path:
    return Path(root or INSTANCE_ROOT_DEFAULT) / PORTS_FILE


def _load_overrides(root: Path | str | None = None) -> dict[str, Any]:
    path = _ports_path(root)
    if not path.is_file():
        return {"tiers": {}, "locals": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {"tiers": {}, "locals": {}}
    data.setdefault("tiers", {})
    data.setdefault("locals", {})
    return data


def _save_overrides(data: dict[str, Any], root: Path | str | None = None) -> Path:
    path = _ports_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def effective_remote_port(tier: int, root: Path | str | None = None) -> int:
    ov = _load_overrides(root).get("tiers", {}).get(str(tier), {})
    if "remote_port" in ov:
        return int(ov["remote_port"])
    if tier == 4:
        # public WSS front stays 443 unless overridden
        return int(TIER_META[4].get("remote_port") or 443)
    return remote_port_for(tier)


def effective_backend_port(tier: int, root: Path | str | None = None) -> int | None:
    if tier != 4:
        return None
    ov = _load_overrides(root).get("tiers", {}).get("4", {})
    if "backend_port" in ov:
        return int(ov["backend_port"])
    return int(TIER_META[4].get("backend_port") or remote_port_for(4))


def get_port_config(*, root: Path | str | None = None) -> dict[str, Any]:
    """Full port config for web UI."""
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    overrides = _load_overrides(root)
    tiers = []
    for t in range(1, TIER_COUNT + 1):
        meta = TIER_META[t]
        remote = effective_remote_port(t, root)
        backend = effective_backend_port(t, root)
        tiers.append(
            {
                "tier": t,
                "label": meta["label"],
                "tech": meta.get("tech"),
                "priority": meta.get("priority"),
                "remote_port": remote,
                "backend_port": backend,
                "default_remote_port": 443 if t == 4 else remote_port_for(t),
                "default_backend_port": remote_port_for(4) if t == 4 else None,
                "overridden": str(t) in overrides.get("tiers", {}),
            }
        )

    locals_out = []
    servers_out = []
    if root.is_dir():
        for p in sorted(root.iterdir()):
            if not p.is_dir():
                continue
            if p.name.startswith(LOCAL_PREFIX):
                env = load_env(p / ".env")
                pb = env.get("PORT_BASE") or ""
                socks = [local_port(pb, t) for t in range(1, TIER_COUNT + 1)] if pb else []
                remotes = {}
                for t in range(1, TIER_COUNT + 1):
                    envf = p / "conf" / "tiers" / f"{t}.env"
                    if not envf.is_file():
                        continue
                    te = load_env(envf)
                    if "REMOTE_PORT" in te:
                        remotes[str(t)] = int(te["REMOTE_PORT"])
                locals_out.append(
                    {
                        "name": p.name,
                        "port_base": pb,
                        "router_port": router_port(pb) if pb else None,
                        "socks_ports": socks,
                        "remote": env.get("REMOTE"),
                        "remote_ip": env.get("REMOTE_IP"),
                        "remote_ports": remotes,
                        "path": str(p),
                    }
                )
            elif p.name.startswith(SERV_PREFIX):
                env = load_env(p / ".env")
                servers_out.append(
                    {
                        "name": p.name,
                        "mode": env.get("MODE"),
                        "path": str(p),
                    }
                )

    return {
        "formula": "10000 + 527 * tier",
        "tiers": tiers,
        "locals": locals_out,
        "servers": servers_out,
        "ports_file": str(_ports_path(root)),
        "instance_root": str(root),
        "edits_template": False,
    }


def set_server_tier_port(
    tier: int,
    *,
    remote_port: int | None = None,
    backend_port: int | None = None,
    root: Path | str | None = None,
    sync_locals: bool = True,
    sync_template: bool = False,
) -> dict[str, Any]:
    """Change a server-side tier listen port and sync live instance configs.

    Writes under INSTANCE_ROOT only (uxplocal.*/conf/tiers, uxpserv.*).
    Template trees are left untouched unless sync_template=True.
    """
    if tier < 1 or tier > TIER_COUNT:
        raise ValueError(f"tier must be 1..{TIER_COUNT}")
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    data = _load_overrides(root)
    entry = dict(data["tiers"].get(str(tier), {}))
    if remote_port is not None:
        entry["remote_port"] = int(remote_port)
    if backend_port is not None and tier == 4:
        entry["backend_port"] = int(backend_port)
    data["tiers"][str(tier)] = entry
    _save_overrides(data, root)

    new_remote = effective_remote_port(tier, root)
    new_backend = effective_backend_port(tier, root)
    updated: list[str] = []

    # Opt-in only — Ports UI / default CLI never rewrite template/
    if sync_template:
        updated.extend(_apply_to_template(tier, new_remote, new_backend))

    if sync_locals and root.is_dir():
        for p in sorted(root.iterdir()):
            if not p.is_dir():
                continue
            if p.name.startswith(LOCAL_PREFIX):
                if _update_local_tier_remote(p, tier, new_remote if tier != 4 else 443):
                    updated.append(p.name)
                    _rerender_local(p)
            elif p.name.startswith(SERV_PREFIX):
                if _update_serv_tier_port(p, tier, new_remote, new_backend):
                    updated.append(p.name)
                    _rerender_serv(p)

    return {
        "tier": tier,
        "remote_port": new_remote,
        "backend_port": new_backend,
        "updated": updated,
        "scope": "instances",
    }


def set_local_port_base(
    name: str,
    port_base: str | int,
    *,
    root: Path | str | None = None,
    prepare: bool = True,
) -> dict[str, Any]:
    """Set PORT_BASE for a uxplocal instance and re-render."""
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    path = root / name if not name.startswith("/") else Path(name)
    if not path.name.startswith(LOCAL_PREFIX):
        path = root / f"{LOCAL_PREFIX}{name.lstrip('.')}"
    if not path.is_dir():
        raise FileNotFoundError(path)
    pb = str(int(port_base))
    write_env(path / ".env", {"PORT_BASE": pb, "UXP_ROUTER_PORT": str(router_port(pb))})
    if prepare:
        _rerender_local(path)
    socks = [local_port(pb, t) for t in range(1, TIER_COUNT + 1)]
    return {
        "name": path.name,
        "port_base": pb,
        "router_port": router_port(pb),
        "socks_ports": socks,
    }


def apply_ports_to_instance(path: Path | str, *, root: Path | str | None = None) -> None:
    """Re-apply current server tier ports onto one instance and re-render."""
    path = Path(path)
    root = Path(root or INSTANCE_ROOT_DEFAULT)
    if path.name.startswith(LOCAL_PREFIX):
        for t in range(1, TIER_COUNT + 1):
            rp = 443 if t == 4 else effective_remote_port(t, root)
            _update_local_tier_remote(path, t, rp)
        _rerender_local(path)
    elif path.name.startswith(SERV_PREFIX):
        for t in range(1, TIER_COUNT + 1):
            _update_serv_tier_port(
                path,
                t,
                effective_remote_port(t, root),
                effective_backend_port(t, root),
            )
        _rerender_serv(path)


def _update_local_tier_remote(inst: Path, tier: int, remote_port: int) -> bool:
    envf = inst / "conf" / "tiers" / f"{tier}.env"
    if not envf.is_file():
        return False
    text = envf.read_text(encoding="utf-8", errors="replace")
    if re.search(r"^REMOTE_PORT=", text, re.M):
        new = re.sub(r"^REMOTE_PORT=.*$", f"REMOTE_PORT={remote_port}", text, flags=re.M)
    else:
        new = text.rstrip() + f"\nREMOTE_PORT={remote_port}\n"
    if new != text:
        envf.write_text(new, encoding="utf-8")
        return True
    return False


def _known_serv_ports_for_tier(tier: int) -> set[int]:
    """Historical + formula listen ports used as serv conf/tiers/{port}.env names."""
    ports = {
        remote_port_for(tier),
        10000 + 527 * tier,
        tier * 10000 + 527,  # legacy 10527 / 20527 / …
    }
    if tier == 4:
        ports.add(443)
        ports.add(int(TIER_META[4].get("backend_port") or remote_port_for(4)))
    return ports


def _update_serv_tier_port(
    inst: Path,
    tier: int,
    remote_port: int,
    backend_port: int | None,
) -> bool:
    """Rename serv tier env file to match listen port; patch xray configs."""
    tiers_dir = inst / "conf" / "tiers"
    if not tiers_dir.is_dir():
        return False
    changed = False
    listen = backend_port if tier == 4 and backend_port else remote_port
    candidates = list(tiers_dir.glob("*.env"))
    target = tiers_dir / f"{listen}.env"
    known = _known_serv_ports_for_tier(tier)

    hit: Path | None = None
    for envf in candidates:
        stem = envf.stem
        if stem.isdigit() and int(stem) in known | {listen}:
            hit = envf
            break
    if hit is None:
        for envf in candidates:
            body = envf.read_text(encoding="utf-8", errors="replace").lower()
            if f"tier{tier}" in body.replace(" ", "") or f"tier {tier}" in body:
                hit = envf
                break
    if hit is None:
        profiles = {
            1: "chacha20-ietf-poly1305",
            2: "chacha20-ietf-poly1305",
            3: "websocket",
            4: "wss",
            5: "reality",
            6: "2022",
            7: "vmess",
            8: "vless",
            9: "trojan",
            10: "grpc",
        }
        key = profiles.get(tier, "")
        for envf in candidates:
            if key and key in envf.read_text(encoding="utf-8", errors="replace").lower():
                hit = envf
                break
    if hit and hit.resolve() != target.resolve():
        if target.exists() and target != hit:
            target.unlink()
        shutil.move(str(hit), str(target))
        changed = True
    elif not hit and not target.exists():
        return False

    if tier == 5:
        reality = inst / "conf" / "reality-server.json"
        if reality.is_file():
            raw = reality.read_text(encoding="utf-8")
            new = re.sub(r'("port"\s*:\s*)\d+', rf"\g<1>{remote_port}", raw, count=1)
            if new != raw:
                reality.write_text(new, encoding="utf-8")
                changed = True
    if tier >= 6:
        extra = inst / "conf" / "xray-extra-server.json"
        if extra.is_file():
            try:
                obj = json.loads(extra.read_text(encoding="utf-8"))
                tags = {
                    6: "ss2022",
                    7: "vmess-ws",
                    8: "vless-ws",
                    9: "trojan",
                    10: "vless-grpc",
                }
                tag = tags.get(tier)
                file_changed = False
                for ib in obj.get("inbounds") or []:
                    if ib.get("tag") == tag or (
                        isinstance(ib.get("port"), int) and ib["port"] in known
                    ):
                        if ib.get("port") != remote_port:
                            ib["port"] = remote_port
                            file_changed = True
                if file_changed:
                    extra.write_text(json.dumps(obj, indent=2) + "\n", encoding="utf-8")
                    changed = True
            except json.JSONDecodeError:
                pass
    return changed


def _apply_to_template(tier: int, remote_port: int, backend_port: int | None) -> list[str]:
    tpl = find_template_root()
    updated: list[str] = []
    # local tier env
    local_env = tpl / "uxplocal" / "conf" / "tiers" / f"{tier}.env"
    if local_env.is_file():
        listen = 443 if tier == 4 else remote_port
        if _update_local_tier_remote(tpl / "uxplocal", tier, listen):
            updated.append(str(local_env.relative_to(tpl.parent)))
    # serv
    serv = tpl / "uxpserv"
    if _update_serv_tier_port(serv, tier, remote_port, backend_port):
        updated.append(f"template/uxpserv tier{tier}")
    return updated


def _rerender_local(path: Path) -> None:
    try:
        from uxp.lifecycle import ops

        ops.prepare(path)
    except Exception:
        # fallback script
        from uxp.util.paths import find_repo_root
        import subprocess

        script = find_repo_root() / "scripts" / "render-uxplocal-conf.sh"
        if script.is_file():
            subprocess.call(["bash", str(script), str(path), str(path / "conf")])


def _rerender_serv(path: Path) -> None:
    try:
        from uxp.lifecycle import ops

        ops.prepare(path)
    except Exception:
        from uxp.util.paths import find_repo_root
        import subprocess

        script = find_repo_root() / "scripts" / "render-uxpserv-conf.sh"
        if script.is_file():
            subprocess.call(["bash", str(script), str(path), str(path / "conf")])
        from uxp.nft.generate import write_nftconf

        write_nftconf(path)
