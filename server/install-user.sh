#!/bin/bash
# Install shadowsocks@ + xray-reality as systemd --user (bins from PREFIX=/usr).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
ENV_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/shadowsocks"
XRAY_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/xray"
SS_PORTS=(10527 20527 30527 40527)
PATH="/usr/bin:/bin:$PATH"

install -d -m 0755 "$UNIT_DIR" "$ENV_DIR" "$XRAY_DIR"
install -m 0644 "$ROOT/shadowsocks-user@.service" "$UNIT_DIR/shadowsocks@.service"
install -m 0755 "$ROOT/ss-server-run" "$ENV_DIR/ss-server-run"

for p in 10527 20527 30527 40527 50527; do
    [[ -f "$ROOT/env/${p}.env" ]] && install -m 0640 "$ROOT/env/${p}.env" "$ENV_DIR/${p}.env"
done

if [[ -f "$ROOT/xray/reality.json" ]]; then
    install -m 0640 "$ROOT/xray/reality.json" "$XRAY_DIR/reality.json"
    install -m 0644 "$ROOT/xray/xray-reality.service" "$UNIT_DIR/xray-reality.service"
fi

command -v ss-v2ray-plugin >/dev/null || echo "WARN: ss-v2ray-plugin not in PATH (PREFIX)" >&2
command -v xray >/dev/null || echo "WARN: xray not in PATH — run: make install PREFIX=/usr" >&2

for p in "${SS_PORTS[@]}" 50527; do
    systemctl --user stop "shadowsocks@${p}.service" 2>/dev/null || true
done
systemctl --user stop xray-reality.service 2>/dev/null || true
pkill -u "$(id -u)" -x ss-server 2>/dev/null || true
pkill -u "$(id -u)" -f 'ss-v2ray-plugin' 2>/dev/null || true
pkill -u "$(id -u)" -x xray 2>/dev/null || true
sleep 0.3

systemctl --user daemon-reload
loginctl enable-linger "$(id -u)" 2>/dev/null || true

for p in "${SS_PORTS[@]}"; do
    systemctl --user enable --now "shadowsocks@${p}.service"
done
systemctl --user disable --now shadowsocks@50527.service 2>/dev/null || true
systemctl --user enable --now xray-reality.service

echo "=== status ==="
systemctl --user --no-pager --legend=false status 'shadowsocks@*.service' xray-reality.service || true
ss -tlnp | grep -E ':(10527|20527|30527|40527|50527)\b' || true
