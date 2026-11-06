#!/bin/bash
# Render local SOCKS JSON for uxplocal from tiers + REMOTE/PORT_BASE
set -euo pipefail
INST="${1:?instance dir}"
OUT="${2:-$INST/conf}"
# shellcheck disable=SC1091
[[ -f "$INST/.env" ]] && set -a && source "$INST/.env" && set +a
REMOTE="${REMOTE:-kr1}"
PORT_BASE="${PORT_BASE:?set PORT_BASE in instance .env (e.g. 5018 or 5028)}"
mkdir -p "$OUT"

render_ssl() {
  local tier=$1 envf=$2
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  local local_port="${PORT_BASE}${tier}"
  local server="${SERVER:-$REMOTE}"
  local remote_port="${REMOTE_PORT:-}"
  if [[ -z "$remote_port" ]]; then
    remote_port="${tier}${REMOTE_PORT_SUFFIX:-0527}"
  fi
  local out="$OUT/ssl${tier}.json"
  MODE="${MODE:-ss}"
  if [[ "${MODE}" = "reality" ]]; then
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

for t in 1 2 3 4; do
  [[ -f "$INST/conf/tiers/${t}.env" ]] && render_ssl "$t" "$INST/conf/tiers/${t}.env"
done

# reality client
if [[ -f "$INST/conf/reality-client.json.in" ]]; then
  local_port="${PORT_BASE}5"
  remote_port="5${REMOTE_PORT_SUFFIX:-0527}"
  sed -e "s/@LOCAL_PORT@/${local_port}/g" \
      -e "s/@SERVER@/${REMOTE}/g" \
      -e "s/@REMOTE_PORT@/${remote_port}/g" \
      "$INST/conf/reality-client.json.in" >"$OUT/reality-client.json"
  echo "wrote $OUT/reality-client.json"
fi
echo "rendered uxplocal conf → $OUT (REMOTE=$REMOTE PORT_BASE=$PORT_BASE)"
