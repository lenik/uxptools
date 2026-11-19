#!/bin/bash
# Render local SOCKS JSON for uxplocal from tiers + REMOTE/PORT_BASE
# Local port formula: PORT_BASE * 10 + tier  (5018 → :50181–:50190)
set -euo pipefail
INST="${1:?instance dir}"
OUT="${2:-$INST/conf}"
# shellcheck disable=SC1091
[[ -f "$INST/.env" ]] && set -a && source "$INST/.env" && set +a
REMOTE="${REMOTE:-kr1}"
PORT_BASE="${PORT_BASE:?set PORT_BASE in instance .env (e.g. 5018 or 5028)}"
mkdir -p "$OUT"

local_port_for() {
  local tier=$1
  echo $((10#$PORT_BASE * 10 + tier))
}

render_ssl() {
  local tier=$1 envf=$2
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  local local_port remote_port server out
  local_port="$(local_port_for "$tier")"
  server="${SERVER:-$REMOTE}"
  remote_port="${REMOTE_PORT:-}"
  if [[ -z "$remote_port" ]]; then
    # 10000 + 527 * tier
    remote_port=$((10000 + 527 * tier))
  fi
  out="$OUT/ssl${tier}.json"
  MODE="${MODE:-ss}"
  if [[ "${MODE}" = "reality" || "${MODE}" = "xray" ]]; then
    return 0
  fi
  python3 - "$out" <<PY
import json, os
cfg = {
  "server": "$server",
  "server_port": int("$remote_port"),
  "local_address": "0.0.0.0",
  "local_port": int("$local_port"),
  "password": os.environ["PASSWORD"],
  "method": os.environ["METHOD"],
  "timeout": 60,
  "mode": "tcp_and_udp",
}
plugin = os.environ.get("PLUGIN", "")
opts = os.environ.get("PLUGIN_OPTS", "").strip('"')
if plugin:
    cfg["plugin"] = plugin.replace("ss-v2ray-plugin", "v2ray-plugin")
    if opts:
        cfg["plugin_opts"] = opts
open("$out","w").write(json.dumps(cfg, indent=2)+"\n")
print("wrote", "$out")
PY
}

render_xray_client() {
  local tier=$1 envf=$2
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  export LOCAL_PORT SERVER="${SERVER:-$REMOTE}" REMOTE_PORT XRAY_PROFILE
  export PASSWORD METHOD UUID WS_HOST WS_PATH SNI ALLOW_INSECURE GRPC_SERVICE
  LOCAL_PORT="$(local_port_for "$tier")"
  export LOCAL_PORT
  local out="$OUT/xray-t${tier}.json"
  python3 - "$out" <<'PY'
import json, os, sys
out = sys.argv[1]
tier_local = int(os.environ["LOCAL_PORT"])
server = os.environ["SERVER"]
remote_port = int(os.environ["REMOTE_PORT"])
profile = os.environ["XRAY_PROFILE"]
uuid = os.environ.get("UUID", "7e1b8f8b-3a5a-43e4-9261-c76336342f72")
inbound = {
  "listen": "0.0.0.0",
  "port": tier_local,
  "protocol": "socks",
  "settings": {"udp": True},
}
outbound = {"tag": "proxy"}
if profile == "ss2022":
    outbound.update({
      "protocol": "shadowsocks",
      "settings": {
        "servers": [{
          "address": server,
          "port": remote_port,
          "method": os.environ.get("METHOD", "2022-blake3-aes-128-gcm"),
          "password": os.environ["PASSWORD"],
        }]
      },
    })
elif profile == "vmess-ws":
    outbound.update({
      "protocol": "vmess",
      "settings": {
        "vnext": [{
          "address": server,
          "port": remote_port,
          "users": [{"id": uuid, "alterId": 0, "security": "auto"}],
        }]
      },
      "streamSettings": {
        "network": "ws",
        "wsSettings": {
          "path": os.environ.get("WS_PATH", "/cdn/download"),
          "headers": {"Host": os.environ.get("WS_HOST", "www.bing.com")},
        },
      },
    })
elif profile == "vless-ws":
    outbound.update({
      "protocol": "vless",
      "settings": {
        "vnext": [{
          "address": server,
          "port": remote_port,
          "users": [{"id": uuid, "encryption": "none"}],
        }]
      },
      "streamSettings": {
        "network": "ws",
        "wsSettings": {
          "path": os.environ.get("WS_PATH", "/api/v1/resource"),
          "headers": {"Host": os.environ.get("WS_HOST", "www.apple.com")},
        },
      },
    })
elif profile == "trojan":
    allow = os.environ.get("ALLOW_INSECURE", "1") not in ("0", "false", "no")
    outbound.update({
      "protocol": "trojan",
      "settings": {
        "servers": [{
          "address": server,
          "port": remote_port,
          "password": os.environ["PASSWORD"],
        }]
      },
      "streamSettings": {
        "network": "tcp",
        "security": "tls",
        "tlsSettings": {
          "serverName": os.environ.get("SNI", "acquisync.com"),
          "allowInsecure": allow,
        },
      },
    })
elif profile == "vless-grpc":
    outbound.update({
      "protocol": "vless",
      "settings": {
        "vnext": [{
          "address": server,
          "port": remote_port,
          "users": [{"id": uuid, "encryption": "none"}],
        }]
      },
      "streamSettings": {
        "network": "grpc",
        "grpcSettings": {"serviceName": os.environ.get("GRPC_SERVICE", "GunService")},
      },
    })
else:
    raise SystemExit(f"unknown XRAY_PROFILE={profile}")

cfg = {
  "log": {"loglevel": "warning"},
  "inbounds": [inbound],
  "outbounds": [outbound, {"protocol": "freedom", "tag": "direct"}],
}
open(out, "w").write(json.dumps(cfg, indent=2) + "\n")
print("wrote", out)
PY
}

export SERVER REMOTE
for t in 1 2 3 4; do
  [[ -f "$INST/conf/tiers/${t}.env" ]] && render_ssl "$t" "$INST/conf/tiers/${t}.env"
done

# reality client (tier 5)
if [[ -f "$INST/conf/reality-client.json.in" ]]; then
  local_port="$(local_port_for 5)"
  remote_port=$((10000 + 527 * 5))
  sed -e "s/@LOCAL_PORT@/${local_port}/g" \
      -e "s/@SERVER@/${REMOTE}/g" \
      -e "s/@REMOTE_PORT@/${remote_port}/g" \
      "$INST/conf/reality-client.json.in" >"$OUT/reality-client.json"
  echo "wrote $OUT/reality-client.json"
fi

# xray tiers 6-10
for t in 6 7 8 9 10; do
  envf="$INST/conf/tiers/${t}.env"
  [[ -f "$envf" ]] || continue
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  if [[ "${MODE:-}" = "xray" ]]; then
    render_xray_client "$t" "$envf"
  fi
done

echo "rendered uxplocal conf → $OUT (REMOTE=$REMOTE PORT_BASE=$PORT_BASE)"
