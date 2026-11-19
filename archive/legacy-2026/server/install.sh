#!/bin/bash
# Install shadowsocks@ template instances on this host (run as root).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
UNIT_DST=/etc/systemd/system/shadowsocks@.service
ENV_DST=/etc/shadowsocks
INSTANCES=(10527 20527 30527 40527 50527)

if [[ "$(id -u)" -ne 0 ]]; then
    echo "run as root: sudo $0" >&2
    exit 1
fi

install -d -m 0755 "$ENV_DST"
install -m 0644 "$ROOT/shadowsocks@.service" "$UNIT_DST"
install -m 0755 "$ROOT/ss-server-run" "$ENV_DST/ss-server-run"

for p in "${INSTANCES[@]}"; do
    install -m 0640 "$ROOT/env/${p}.env" "$ENV_DST/${p}.env"
done

# Stop legacy json / libev template instances (best-effort).
systemctl stop shadowsocks-libev.service 2>/dev/null || true
systemctl disable shadowsocks-libev.service 2>/dev/null || true
for p in 18385 25876 18386; do
    systemctl stop "shadowsocks-libev@${p}.service" 2>/dev/null || true
    systemctl disable "shadowsocks-libev@${p}.service" 2>/dev/null || true
done
# Kill leftover ss-server from old setups.
pkill -x ss-server 2>/dev/null || true
sleep 0.5

systemctl daemon-reload

for p in "${INSTANCES[@]}"; do
    systemctl enable --now "shadowsocks@${p}.service"
done

echo "=== status ==="
systemctl --no-pager --legend=false status 'shadowsocks@*.service' || true
ss -tlnp | grep -E ':(10527|20527|30527|40527|50527)\b' || true

for p in "${INSTANCES[@]}"; do
    if timeout 2 bash -c "echo >/dev/tcp/127.0.0.1/$p"; then
        echo "port $p OK"
    else
        echo "port $p FAIL" >&2
    fi
done
