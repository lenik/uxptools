#!/bin/bash
# Bare-metal start for uxpserv instance (no Docker, no Python required on host).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
[[ -f "$ROOT/.env" ]] && set -a && source "$ROOT/.env" && set +a

NAME="$(basename "$ROOT")"
PREFIX="uxp-${NAME//./-}"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
LOG="$ROOT/log"
PATH="${HOME}/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin"
export PATH

mkdir -p "$UNIT_DIR" "$LOG" "$ROOT/conf/certs"

# Ensure log files are writable by this user (docker leftover root logs break STDOUT=append)
for lf in "$LOG"/*.log; do
  [[ -e "$lf" ]] || continue
  if [[ ! -w "$lf" ]]; then
    mv -f "$lf" "$lf.root-old" 2>/dev/null || rm -f "$lf" 2>/dev/null || true
  fi
done

# Self-signed TLS for Trojan inbound when missing
if [[ ! -f "$ROOT/conf/certs/trojan.crt" || ! -f "$ROOT/conf/certs/trojan.key" ]]; then
  if command -v openssl >/dev/null; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
      -keyout "$ROOT/conf/certs/trojan.key" \
      -out "$ROOT/conf/certs/trojan.crt" \
      -subj "/CN=${UXP_SITE:-acquisync.com}" >/dev/null 2>&1 || true
  fi
fi
# Xray resolves relative cert paths against the binary dir — force absolute
if [[ -f "$ROOT/conf/xray-extra-server.json" ]]; then
  python3 - "$ROOT" <<'PY' || true
import json, sys
root = sys.argv[1]
path = f"{root}/conf/xray-extra-server.json"
obj = json.loads(open(path, encoding="utf-8").read())
crt = f"{root}/conf/certs/trojan.crt"
key = f"{root}/conf/certs/trojan.key"
changed = False
for ib in obj.get("inbounds") or []:
    tls = (ib.get("streamSettings") or {}).get("tlsSettings") or {}
    for c in tls.get("certificates") or []:
        for k, v in (("certificateFile", crt), ("keyFile", key)):
            if k in c and c[k] != v:
                c[k] = v
                changed = True
if changed:
    open(path, "w", encoding="utf-8").write(json.dumps(obj, indent=2) + "\n")
PY
fi

# Prefer repo/share render if present; else assume conf already rendered.
REPO="${REPO:-}"
if [[ -n "$REPO" && -x "$REPO/scripts/render-uxpserv-conf.sh" ]]; then
  "$REPO/scripts/render-uxpserv-conf.sh" "$ROOT" "$ROOT/conf"
elif command -v python3 >/dev/null && python3 -c 'import uxp.lifecycle.render' 2>/dev/null; then
  python3 -m uxp.lifecycle prepare "$ROOT"
fi

loginctl enable-linger "$(id -u)" 2>/dev/null || true

write_ss_unit() {
  local conf=$1 port=$2 uname=$3
  cat >"$UNIT_DIR/$uname" <<EOF
[Unit]
Description=uxpserv ${NAME} ss-server :${port}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${ROOT}
Environment=PATH=${HOME}/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin
ExecStart=/usr/bin/ss-server -c ${conf} -u
Restart=on-failure
RestartSec=2
StandardOutput=append:${LOG}/ss-${port}.log
StandardError=append:${LOG}/ss-${port}.log

[Install]
WantedBy=default.target
EOF
}

shopt -s nullglob
STARTED=()
for conf in "$ROOT"/conf/ss-*.json; do
  base=$(basename "$conf" .json)   # ss-10527
  port=${base#ss-}
  uname="${PREFIX}-ss-${port}.service"
  write_ss_unit "$conf" "$port" "$uname"
  STARTED+=("$uname")
done

XRAY_BIN=$(command -v xray || true)
if [[ -n "$XRAY_BIN" && -f "$ROOT/conf/reality-server.json" ]]; then
  uname="${PREFIX}-xray-reality.service"
  cat >"$UNIT_DIR/$uname" <<EOF
[Unit]
Description=uxpserv ${NAME} xray reality
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment=PATH=${HOME}/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin
ExecStart=${XRAY_BIN} run -config ${ROOT}/conf/reality-server.json
Restart=on-failure
RestartSec=2
StandardOutput=append:${LOG}/xray-reality.log
StandardError=append:${LOG}/xray-reality.log

[Install]
WantedBy=default.target
EOF
  STARTED+=("$uname")
fi

if [[ -n "$XRAY_BIN" && -f "$ROOT/conf/xray-extra-server.json" ]]; then
  uname="${PREFIX}-xray-extra.service"
  cat >"$UNIT_DIR/$uname" <<EOF
[Unit]
Description=uxpserv ${NAME} xray extra (ss2022/vmess/vless/trojan/grpc)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment=PATH=${HOME}/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin
ExecStart=${XRAY_BIN} run -config ${ROOT}/conf/xray-extra-server.json
Restart=on-failure
RestartSec=2
StandardOutput=append:${LOG}/xray-extra.log
StandardError=append:${LOG}/xray-extra.log

[Install]
WantedBy=default.target
EOF
  STARTED+=("$uname")
fi

systemctl --user daemon-reload
# Stop stale units from older port layouts (same instance prefix)
shopt -s nullglob
for unit_path in "$UNIT_DIR"/${PREFIX}-*.service; do
  u=$(basename "$unit_path")
  keep=0
  for s in "${STARTED[@]}"; do
    if [[ "$u" == "$s" ]]; then
      keep=1
      break
    fi
  done
  if [[ "$keep" -eq 0 ]]; then
    systemctl --user disable --now "$u" 2>/dev/null || true
    rm -f "$unit_path"
  fi
done
fail=0
for u in "${STARTED[@]}"; do
  systemctl --user enable "$u" >/dev/null 2>&1 || true
  # restart so updated conf/ports take effect even when already active
  if ! systemctl --user restart "$u"; then
    echo "warn: failed to start $u" >&2
    fail=1
  fi
done

# nftconf firewall (best-effort)
if [[ -f "$ROOT/conf/nftconf.conf" ]] && command -v nftconf >/dev/null; then
  sudo -n nftconf load ${NFTCONF_FORCE:+-f} "$ROOT/conf/nftconf.conf" \
    || sudo -n nftconf load ${NFTCONF_FORCE:+-f} "$ROOT/conf/nftconf.conf" \
    || echo "warn: nftconf load failed (check GCP/firewall too)" >&2
fi

echo "=== bare-up ${NAME} ==="
systemctl --user --no-pager --legend=false status "${PREFIX}-*" 2>/dev/null || true
ss -lntp 2>/dev/null | grep -E ':(10527|11054|11581|12108|12635|13162|13689|14216|14743|15270)\b' || true
exit "$fail"
