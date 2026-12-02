"""Proxy channel catalog — 10 diverse techs for censorship resilience.

Local SOCKS port:  int(PORT_BASE) * 10 + tier   (e.g. 5018 → :50181–:50190)
Router:            int(PORT_BASE) * 10           (e.g. :50180)
Remote listen:     10000 + 527 * tier            (tier4 WSS public front is :443)
"""
from __future__ import annotations

from typing import Any

TIER_COUNT = 10


def remote_port_for(tier: int) -> int:
    """Default remote listen port: 10000 + 527 * tier."""
    return 10000 + 527 * int(tier)


# Diverse stack covering: plain AEAD, alt ciphers, WS/WSS, Reality, SS2022,
# VMess, VLESS+TLS, Trojan, gRPC — so some candidates remain when others fail.
TIER_META: dict[int, dict[str, Any]] = {
    1: {
        "label": "SS AEAD",
        "tech": "shadowsocks-chacha20-ietf-poly1305",
        "priority": "low",
        "remote_port": remote_port_for(1),  # 10527
        "color": "#5b8def",
        "kind": "ss",
    },
    2: {
        "label": "SS chacha20-ietf-poly1305",
        "tech": "shadowsocks-chacha20-ietf-poly1305",
        "priority": "low",
        "remote_port": remote_port_for(2),  # 11054
        "color": "#6c5ce7",
        "kind": "ss",
    },
    3: {
        "label": "SS + WebSocket",
        "tech": "ss-v2ray-ws",
        "priority": "medium",
        "remote_port": remote_port_for(3),  # 11581
        "color": "#00b894",
        "kind": "ss",
    },
    4: {
        "label": "SS + WSS",
        "tech": "ss-v2ray-wss",
        "priority": "high",
        "remote_port": 443,  # public TLS front
        "backend_port": remote_port_for(4),  # 12108 nginx → ss
        "color": "#00cec9",
        "kind": "ss",
    },
    5: {
        "label": "Xray Reality",
        "tech": "vless-reality",
        "priority": "high",
        "remote_port": remote_port_for(5),  # 12635
        "color": "#fd79a8",
        "kind": "xray",
    },
    6: {
        "label": "SS2022",
        "tech": "xray-shadowsocks-2022",
        "priority": "medium",
        "remote_port": remote_port_for(6),  # 13162
        "color": "#e17055",
        "kind": "xray",
    },
    7: {
        "label": "VMess + WS",
        "tech": "xray-vmess-ws",
        "priority": "medium",
        "remote_port": remote_port_for(7),  # 13689
        "color": "#fdcb6e",
        "kind": "xray",
    },
    8: {
        "label": "VLESS + WS/TLS",
        "tech": "xray-vless-ws-tls",
        "priority": "high",
        "remote_port": remote_port_for(8),  # 14216
        "color": "#55efc4",
        "kind": "xray",
    },
    9: {
        "label": "Trojan",
        "tech": "xray-trojan",
        "priority": "high",
        "remote_port": remote_port_for(9),  # 14743
        "color": "#a29bfe",
        "kind": "xray",
    },
    10: {
        "label": "VLESS + gRPC",
        "tech": "xray-vless-grpc",
        "priority": "high",
        "remote_port": remote_port_for(10),  # 15270
        "color": "#ff7675",
        "kind": "xray",
    },
}


def local_port(port_base: str | int, tier: int) -> int:
    return int(port_base) * 10 + int(tier)


def router_port(port_base: str | int) -> int:
    return int(port_base) * 10


def all_remote_ports(*, include_wss_front: bool = True) -> list[int]:
    ports: list[int] = []
    for t, m in TIER_META.items():
        if t == 4:
            ports.append(int(m.get("backend_port") or remote_port_for(4)))
            if include_wss_front:
                ports.append(443)
        else:
            ports.append(int(m["remote_port"]))
    return sorted(set(ports))


def socks_ports(port_base: str | int) -> list[int]:
    return [local_port(port_base, t) for t in range(1, TIER_COUNT + 1)]


def router_backends(port_base: str | int) -> str:
    """proxy-router --backends string."""
    parts = []
    for t in range(1, TIER_COUNT + 1):
        pri = TIER_META[t]["priority"]
        parts.append(f"{pri}:127.0.0.1:{local_port(port_base, t)}")
    return ",".join(parts)


def port_grep_pattern() -> str:
    """Regex fragment for ss/grep of all remote listen ports (no 443)."""
    return "|".join(str(p) for p in all_remote_ports(include_wss_front=False) if p != 443)
