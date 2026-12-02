#!/bin/bash
# Install 10 per-tier systemd *system* units (+ router) for one uxplocal instance.
# One elevation (sudo/pkexec) for the whole batch — not once per unit.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
[[ -f "$ROOT/.env" ]] && set -a && source "$ROOT/.env" && set +a
MODE="${MODE:-docker}"
NAME="$(basename "$ROOT")"
INST_KEY="${NAME//./-}"
PREFIX="uxptools-${INST_KEY}"
UNIT_DIR_TMP="$(mktemp -d)"
trap 'rm -rf "$UNIT_DIR_TMP"' EXIT
mkdir -p "$ROOT/log" "$ROOT/log/proxy-router"

if [[ "$MODE" == "docker" ]]; then
  # Docker: single compose wrapper (system unit)
  UNIT="$UNIT_DIR_TMP/${PREFIX}-compose.service"
  COMPOSE_FILE="$ROOT/docker-compose.yml"
  [[ "${NETWORK_MODE:-host}" == "bridge" ]] && COMPOSE_FILE="$ROOT/docker-compose.bridge.yml"
  cat >"$UNIT" <<EOF
[Unit]
Description=uxplocal $NAME (docker compose)
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=$ROOT
Environment=UXP_INSTANCE=$ROOT
ExecStart=/usr/bin/make -C $ROOT up
ExecStop=/usr/bin/make -C $ROOT down
TimeoutStartSec=120

[Install]
WantedBy=multi-user.target
EOF
elif [[ "$MODE" == "bare" ]]; then
  # Prefer python render so conf/ is fresh
  if python3 -c 'import uxp.lifecycle.render' 2>/dev/null; then
    python3 -c "from uxp.lifecycle.render import render_uxplocal; from pathlib import Path; render_uxplocal(Path('$ROOT'))" \
      2>/dev/null || true
  fi
  PORT_BASE="${PORT_BASE:?PORT_BASE missing in .env}"

  write_ss() {
    local tier="$1" conf="$ROOT/conf/ssl${tier}.json"
    [[ -f "$conf" ]] || return 0
    local uname="${PREFIX}-t$(printf '%02d' "$tier").service"
    local ss_bin="/usr/bin/ss-local"
    [[ -x /usr/bin/sslocal ]] && ss_bin=/usr/bin/sslocal
    cat >"$UNIT_DIR_TMP/$uname" <<EOF
[Unit]
Description=uxptools $NAME tier $tier (ss-local)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$ROOT
ExecStart=$ss_bin -c $conf -u
Restart=on-failure
RestartSec=2
StandardOutput=append:$ROOT/log/ssl${tier}.log
StandardError=append:$ROOT/log/ssl${tier}.log

[Install]
WantedBy=multi-user.target
EOF
  }

  write_xray() {
    local tier="$1" conf="$2" tag="$3"
    [[ -f "$conf" ]] || return 0
    local uname="${PREFIX}-t$(printf '%02d' "$tier").service"
    local xray_bin
    xray_bin="$(command -v xray || true)"
    [[ -n "$xray_bin" ]] || xray_bin=/usr/bin/xray
    cat >"$UNIT_DIR_TMP/$uname" <<EOF
[Unit]
Description=uxptools $NAME tier $tier ($tag)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$ROOT
ExecStart=$xray_bin run -config $conf
Restart=on-failure
RestartSec=2
StandardOutput=append:$ROOT/log/${tag}.log
StandardError=append:$ROOT/log/${tag}.log

[Install]
WantedBy=multi-user.target
EOF
  }

  write_ss 1
  write_ss 2
  write_ss 3
  write_ss 4
  write_xray 5 "$ROOT/conf/reality-client.json" reality-client
  for t in 6 7 8 9 10; do
    write_xray "$t" "$ROOT/conf/xray-t${t}.json" "xray-t${t}"
  done

  if [[ "${UXP_ROUTER_ENABLE:-1}" != "0" && "${UXP_ROUTER_ENABLE:-1}" != "false" && "${UXP_ROUTER_ENABLE:-1}" != "no" ]]; then
    ROUTER_PORT="${UXP_ROUTER_PORT:-$((PORT_BASE * 10))}"
    BACKENDS=""
    for t in $(seq 1 10); do
      if [[ $t -le 2 ]]; then pri=low
      elif [[ $t -eq 3 || $t -eq 6 || $t -eq 7 ]]; then pri=medium
      else pri=high
      fi
      lp=$((PORT_BASE * 10 + t))
      [[ -n "$BACKENDS" ]] && BACKENDS+=","
      BACKENDS+="${pri}:127.0.0.1:${lp}"
    done
    PR=""
    for c in \
      "${UXP_RUNTIME:-}/lib/proxy-router/proxy_router.py" \
      "$(python3 -c 'from uxp.util.paths import find_repo_root; print(find_repo_root())' 2>/dev/null)/subprojects/proxy-router/proxy_router.py" \
      /usr/share/uxptools/proxy-router/proxy_router.py
    do
      [[ -n "$c" && -f "$c" ]] && PR="$c" && break
    done
    if [[ -n "$PR" ]]; then
      cat >"$UNIT_DIR_TMP/${PREFIX}-router.service" <<EOF
[Unit]
Description=uxptools $NAME proxy-router
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$ROOT
ExecStart=/usr/bin/python3 $PR --listen 0.0.0.0:${ROUTER_PORT} --backends ${BACKENDS} --log-dir $ROOT/log/proxy-router
Restart=on-failure
RestartSec=2
StandardOutput=append:$ROOT/log/proxy-router-main.log
StandardError=append:$ROOT/log/proxy-router-main.log

[Install]
WantedBy=multi-user.target
EOF
    else
      echo "warn: proxy_router.py not found; router unit skipped" >&2
    fi
  fi
else
  echo "install: MODE=$MODE unsupported" >&2
  exit 1
fi

mapfile -t UNITS < <(find "$UNIT_DIR_TMP" -maxdepth 1 -name '*.service' -printf '%f\n' | sort)
if [[ ${#UNITS[@]} -eq 0 ]]; then
  echo "install: no units generated" >&2
  exit 1
fi

echo ">> preparing ${#UNITS[@]} system units for $NAME (prefix $PREFIX)"

# One elevation for the whole batch (sudo credential cache / polkit keep).
run_root() {
  if [[ "$(id -u)" -eq 0 ]]; then
    bash -c "$1"
  elif command -v sudo >/dev/null 2>&1; then
    # -v refreshes timestamp once; subsequent sudo -n may work within timeout
    sudo -v
    sudo bash -c "$1"
  elif command -v pkexec >/dev/null 2>&1; then
    pkexec bash -c "$1"
  else
    echo "install: need root (sudo or pkexec)" >&2
    exit 1
  fi
}

UNIT_LIST="${UNITS[*]}"
SRC="$UNIT_DIR_TMP"
run_root "
set -euo pipefail
# drop legacy user compose unit if present
rm -f \"\${XDG_CONFIG_HOME:-/root/.config}/systemd/user/uxp-${INST_KEY}-compose.service\" 2>/dev/null || true
for u in $UNIT_LIST; do
  install -m 644 \"$SRC/\$u\" \"/etc/systemd/system/\$u\"
done
systemctl daemon-reload
for u in $UNIT_LIST; do
  systemctl enable --now \"\$u\"
  echo \"enabled \$u\"
done
"

echo "installed ${#UNITS[@]} systemd system services for $NAME"
echo "inspect: systemctl status '${PREFIX}-*'"
echo "OK $PREFIX"
