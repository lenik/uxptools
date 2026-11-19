#!/bin/bash
# Render /etc/uxp JSON for uxpserv from instance conf/tiers/*.env + reality + xray-extra
# Tier filename is the listen port: conf/tiers/10527.env → ss-10527.json
set -euo pipefail
INST="${1:?instance dir}"
OUT="${2:-$INST/conf}"
mkdir -p "$OUT" "$OUT/certs"

render_ss() {
  local port=$1 envf=$2 out=$3
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  python3 - "$out" <<PY
import json, os
cfg = {
  "server": os.environ.get("BIND", "0.0.0.0"),
  "server_port": int("$port"),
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
open("$out", "w").write(json.dumps(cfg, indent=2) + "\n")
print("wrote", "$out")
PY
}

shopt -s nullglob
for envf in "$INST"/conf/tiers/*.env; do
  base=$(basename "$envf" .env)
  [[ "$base" =~ ^[0-9]+$ ]] || continue
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  if [[ "${METHOD:-}" = "reality" || "${MODE:-}" = "reality" || "${MODE:-}" = "xray" ]]; then
    continue
  fi
  render_ss "$base" "$envf" "$OUT/ss-${base}.json"
done

if [[ -f "$INST/conf/reality-server.json" && "$INST/conf/reality-server.json" -ef "$OUT/reality-server.json" ]]; then
  :
elif [[ -f "$INST/conf/reality-server.json" ]]; then
  cp -f "$INST/conf/reality-server.json" "$OUT/reality-server.json"
fi

if [[ -f "$INST/conf/xray-extra-server.json" ]]; then
  if [[ "$INST/conf/xray-extra-server.json" -ef "$OUT/xray-extra-server.json" ]]; then
    :
  else
    cp -f "$INST/conf/xray-extra-server.json" "$OUT/xray-extra-server.json"
  fi
  echo "wrote $OUT/xray-extra-server.json"
fi

# Self-signed cert for Trojan inbound (lab); replace with real certs in prod
if [[ ! -f "$OUT/certs/trojan.crt" || ! -f "$OUT/certs/trojan.key" ]]; then
  if command -v openssl >/dev/null 2>&1; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
      -subj "/CN=acquisync.com" \
      -keyout "$OUT/certs/trojan.key" \
      -out "$OUT/certs/trojan.crt" >/dev/null 2>&1 || true
    echo "wrote $OUT/certs/trojan.{crt,key}"
  fi
fi

# nftconf ports (10 tiers)
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PYTHONPATH="$REPO_ROOT${PYTHONPATH:+:$PYTHONPATH}" python3 - <<PY
from uxp.nft.generate import write_nftconf
write_nftconf("$INST")
print("wrote $INST/conf/nftconf.conf")
PY

echo "rendered uxpserv conf → $OUT"
