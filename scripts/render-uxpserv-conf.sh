#!/bin/bash
# Render /etc/uxp JSON for uxpserv from instance conf/tiers/*.env + reality-server.json
# Tier filename is the listen port: conf/tiers/10527.env → ss-10527.json
set -euo pipefail
INST="${1:?instance dir}"
OUT="${2:-$INST/conf}"
mkdir -p "$OUT"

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
  # reality tier may be named 50527.env with METHOD=reality — skip ss render
  # shellcheck disable=SC1090
  set -a; source "$envf"; set +a
  if [[ "${METHOD:-}" = "reality" || "${MODE:-}" = "reality" ]]; then
    continue
  fi
  render_ss "$base" "$envf" "$OUT/ss-${base}.json"
done

if [[ -f "$INST/conf/reality-server.json" && "$INST/conf/reality-server.json" -ef "$OUT/reality-server.json" ]]; then
  :
elif [[ -f "$INST/conf/reality-server.json" ]]; then
  cp -f "$INST/conf/reality-server.json" "$OUT/reality-server.json"
fi
echo "rendered uxpserv conf → $OUT"
