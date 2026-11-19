#!/bin/bash
# uxpserv — start remote proxies from /etc/uxp (ss-*.json + xray configs)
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

start_xray() {
  local name=$1 conf=$2
  [[ -f "$conf" ]] || { log "skip $name"; return 0; }
  log "start xray $name"
  xray run -config "$conf" >>"$LOG/$name.log" 2>&1 &
  echo $! >/var/run/uxp/$name.pid
}

shopt -s nullglob
for conf in "$CONF"/ss-*.json; do
  start_ss "$conf"
done

start_xray xray-reality "$CONF/reality-server.json"
start_xray xray-extra "$CONF/xray-extra-server.json"

log "ready SITE=${UXP_SITE:-}"
wait -n || true
while true; do sleep 3600; done
