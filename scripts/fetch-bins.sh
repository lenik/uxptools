#!/bin/bash
# Populate vendor/ with xray (+ optional ss-v2ray-plugin copy).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VER="${XRAY_VERSION:-v25.9.11}"
mkdir -p "$ROOT/vendor"
cd "$ROOT/vendor"

if [[ ! -x xray ]]; then
    echo "fetching Xray-core $VER ..."
    curl -fsSL -o xray.zip \
        "https://github.com/XTLS/Xray-core/releases/download/${VER}/Xray-linux-64.zip"
    unzip -oq xray.zip xray
    chmod 755 xray
    rm -f xray.zip
    ./xray version | head -2
fi

if [[ ! -x ss-v2ray-plugin ]]; then
    if [[ -x /usr/bin/ss-v2ray-plugin ]]; then
        cp -a /usr/bin/ss-v2ray-plugin ss-v2ray-plugin
        echo "copied ss-v2ray-plugin from /usr/bin"
    else
        echo "WARN: ss-v2ray-plugin missing — install package shadowsocks-v2ray-plugin" >&2
    fi
fi
