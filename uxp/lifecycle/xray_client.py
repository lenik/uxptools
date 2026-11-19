"""Render uxplocal xray-t{N}.json client configs for tiers 6–10."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping

from uxp.tiers import local_port as tier_local_port, remote_port_for


def render_xray_tier_client(
    *,
    tier: int,
    remote: str,
    port_base: str | int,
    tier_env: Mapping[str, str],
    out_dir: Path,
) -> Path | None:
    if (tier_env.get("MODE") or "").lower() != "xray":
        return None
    profile = tier_env.get("XRAY_PROFILE") or ""
    if not profile:
        return None
    server = tier_env.get("SERVER") or remote
    remote_port = int(tier_env.get("REMOTE_PORT") or remote_port_for(tier))
    local = tier_local_port(port_base, tier)
    uuid = tier_env.get("UUID") or "7e1b8f8b-3a5a-43e4-9261-c76336342f72"

    inbound: dict[str, Any] = {
        "listen": "0.0.0.0",
        "port": local,
        "protocol": "socks",
        "settings": {"udp": True},
    }
    outbound: dict[str, Any] = {"tag": "proxy"}

    if profile == "ss2022":
        outbound.update(
            {
                "protocol": "shadowsocks",
                "settings": {
                    "servers": [
                        {
                            "address": server,
                            "port": remote_port,
                            "method": tier_env.get("METHOD") or "2022-blake3-aes-128-gcm",
                            "password": tier_env["PASSWORD"],
                        }
                    ]
                },
            }
        )
    elif profile == "vmess-ws":
        outbound.update(
            {
                "protocol": "vmess",
                "settings": {
                    "vnext": [
                        {
                            "address": server,
                            "port": remote_port,
                            "users": [{"id": uuid, "alterId": 0, "security": "auto"}],
                        }
                    ]
                },
                "streamSettings": {
                    "network": "ws",
                    "wsSettings": {
                        "path": tier_env.get("WS_PATH") or "/cdn/download",
                        "headers": {"Host": tier_env.get("WS_HOST") or "www.bing.com"},
                    },
                },
            }
        )
    elif profile == "vless-ws":
        outbound.update(
            {
                "protocol": "vless",
                "settings": {
                    "vnext": [
                        {
                            "address": server,
                            "port": remote_port,
                            "users": [{"id": uuid, "encryption": "none"}],
                        }
                    ]
                },
                "streamSettings": {
                    "network": "ws",
                    "wsSettings": {
                        "path": tier_env.get("WS_PATH") or "/api/v1/resource",
                        "headers": {"Host": tier_env.get("WS_HOST") or "www.apple.com"},
                    },
                },
            }
        )
    elif profile == "trojan":
        allow = (tier_env.get("ALLOW_INSECURE") or "1") not in ("0", "false", "no")
        outbound.update(
            {
                "protocol": "trojan",
                "settings": {
                    "servers": [
                        {
                            "address": server,
                            "port": remote_port,
                            "password": tier_env["PASSWORD"],
                        }
                    ]
                },
                "streamSettings": {
                    "network": "tcp",
                    "security": "tls",
                    "tlsSettings": {
                        "serverName": tier_env.get("SNI") or "acquisync.com",
                        "allowInsecure": allow,
                    },
                },
            }
        )
    elif profile == "vless-grpc":
        outbound.update(
            {
                "protocol": "vless",
                "settings": {
                    "vnext": [
                        {
                            "address": server,
                            "port": remote_port,
                            "users": [{"id": uuid, "encryption": "none"}],
                        }
                    ]
                },
                "streamSettings": {
                    "network": "grpc",
                    "grpcSettings": {
                        "serviceName": tier_env.get("GRPC_SERVICE") or "GunService"
                    },
                },
            }
        )
    else:
        return None

    cfg = {
        "log": {"loglevel": "warning"},
        "inbounds": [inbound],
        "outbounds": [outbound, {"protocol": "freedom", "tag": "direct"}],
    }
    out = out_dir / f"xray-t{tier}.json"
    out.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    return out
