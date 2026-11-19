#!/bin/bash
# uxplocal — SOCKS tiers 1–10 + optional proxy-router
set -euo pipefail

CONF="${UXP_CONF_DIR:-/etc/uxp}"
LOG="${UXP_LOG_DIR:-/var/log/uxp}"
PORT_BASE="${UXP_PORT_BASE:?set UXP_PORT_BASE (e.g. 5028 → :50281–:50290)}"
ROUTER_PORT="${UXP_ROUTER_PORT:-$((10#$PORT_BASE * 10))}"
mkdir -p "$LOG" /var/run/uxp

log() { echo "[uxplocal] $*" | tee -a "$LOG/uxplocal.log"; }

start_ss_local() {
  local name=$1 conf=$2
  [[ -f "$conf" ]] || { log "skip $name"; return 0; }
  log "start ss-local $name"
  ss-local -c "$conf" -u >>"$LOG/$name.log" 2>&1 &
  echo $! >/var/run/uxp/$name.pid
}

start_xray() {
  local name=$1 conf=$2
  [[ -f "$conf" ]] || return 0
  log "start xray $name"
  xray run -config "$conf" >>"$LOG/$name.log" 2>&1 &
  echo $! >/var/run/uxp/$name.pid
}

start_ss_local ssl1 "$CONF/ssl1.json"
start_ss_local ssl2 "$CONF/ssl2.json"
start_ss_local ssl3 "$CONF/ssl3.json"
start_ss_local ssl4 "$CONF/ssl4.json"

start_xray xray-client "$CONF/reality-client.json"
for t in 6 7 8 9 10; do
  start_xray "xray-t${t}" "$CONF/xray-t${t}.json"
done

if [[ "${UXP_ROUTER_ENABLE:-1}" = "1" ]]; then
  backends=""
  for t in 1 2 3 4 5 6 7 8 9 10; do
    port=$((10#$PORT_BASE * 10 + t))
    case $t in
      1|2) pri=low ;;
      3|6|7) pri=medium ;;
      *) pri=high ;;
    esac
    [[ -n "$backends" ]] && backends+=","
    backends+="${pri}:127.0.0.1:${port}"
  done
  log "start proxy-router :$ROUTER_PORT → tiers 1..10"
  python3 /opt/proxy-router/proxy_router.py \
    --listen "0.0.0.0:${ROUTER_PORT}" \
    --backends "$backends" \
    --log-dir "$LOG/proxy-router" \
    >>"$LOG/proxy-router-main.log" 2>&1 &
  echo $! >/var/run/uxp/proxy-router.pid
fi

log "ready REMOTE=${UXP_REMOTE:-} PORT_BASE=$PORT_BASE router=$ROUTER_PORT"
wait -n || true
while true; do sleep 3600; done
