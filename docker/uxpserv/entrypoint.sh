#!/bin/bash
# uxpserv — start remote proxies from /etc/uxp (ss-*.json + optional reality)
set -euo pipefail

CONF="${UXP_CONF_DIR:-/etc/uxp}"
LOG="${UXP_LOG_DIR:-/var/log/uxp}"
mkdir -p "$LOG" /var/run/uxp

log() { echo "[uxpserv] $*" | tee -a "$LOG/uxpserv.log"; }

start_ss() {
  local conf=$1
  local name
  name=$(basename "$conf" .json)
  log "start ss-server $name"
  ss-server -c "$conf" -u >>"$LOG/$name.log" 2>&1 &
  echo $! >/var/run/uxp/$name.pid
}

shopt -s nullglob
for conf in "$CONF"/ss-*.json; do
  start_ss "$conf"
done

if [[ -f "$CONF/reality-server.json" ]]; then
  log "start xray reality"
  xray run -config "$CONF/reality-server.json" >>"$LOG/xray-reality.log" 2>&1 &
  echo $! >/var/run/uxp/xray.pid
else
  log "skip xray (no reality-server.json)"
fi

log "ready SITE=${UXP_SITE:-}"
wait -n || true
while true; do sleep 3600; done
