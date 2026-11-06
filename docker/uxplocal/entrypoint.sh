#!/bin/bash
# uxplocal — SOCKS tiers from conf + optional proxy-router
# Ports come from rendered JSON / UXP_* env (set by instance .env via compose).
set -euo pipefail

CONF="${UXP_CONF_DIR:-/etc/uxp}"
LOG="${UXP_LOG_DIR:-/var/log/uxp}"
PORT_BASE="${UXP_PORT_BASE:?set UXP_PORT_BASE (e.g. 5028 → :50281–:50285)}"
# default router = PORT_BASE + "0" (5028 → 50280)
ROUTER_PORT="${UXP_ROUTER_PORT:-${PORT_BASE}0}"
mkdir -p "$LOG" /var/run/uxp

log() { echo "[uxplocal] $*" | tee -a "$LOG/uxplocal.log"; }

start_ss_local() {
  local name=$1 conf=$2
  [[ -f "$conf" ]] || { log "skip $name"; return 0; }
  log "start ss-local $name"
  ss-local -c "$conf" -u >>"$LOG/$name.log" 2>&1 &
  echo $! >/var/run/uxp/$name.pid
}

start_ss_local ssl1 "$CONF/ssl1.json"
start_ss_local ssl2 "$CONF/ssl2.json"
start_ss_local ssl3 "$CONF/ssl3.json"
start_ss_local ssl4 "$CONF/ssl4.json"

if [[ -f "$CONF/reality-client.json" ]]; then
  log "start xray reality client"
  xray run -config "$CONF/reality-client.json" >>"$LOG/xray-client.log" 2>&1 &
  echo $! >/var/run/uxp/xray-client.pid
fi

if [[ "${UXP_ROUTER_ENABLE:-1}" = "1" ]]; then
  log "start proxy-router :$ROUTER_PORT → ${PORT_BASE}1..${PORT_BASE}5"
  python3 /opt/proxy-router/proxy_router.py \
    --listen "0.0.0.0:${ROUTER_PORT}" \
    --backends "low:127.0.0.1:${PORT_BASE}1,medium:127.0.0.1:${PORT_BASE}2,medium:127.0.0.1:${PORT_BASE}3,high:127.0.0.1:${PORT_BASE}4,high:127.0.0.1:${PORT_BASE}5" \
    --log-dir "$LOG/proxy-router" \
    >>"$LOG/proxy-router-main.log" 2>&1 &
  echo $! >/var/run/uxp/proxy-router.pid
fi

log "ready REMOTE=${UXP_REMOTE:-} PORT_BASE=$PORT_BASE router=$ROUTER_PORT"
wait -n || true
while true; do sleep 3600; done
