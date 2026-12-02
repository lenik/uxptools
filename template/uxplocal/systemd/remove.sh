#!/bin/bash
# Remove per-tier systemd *system* units (+ router / legacy user units) for this instance.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
[[ -f "$ROOT/.env" ]] && set -a && source "$ROOT/.env" && set +a
MODE="${MODE:-docker}"
NAME="$(basename "$ROOT")"
INST_KEY="${NAME//./-}"
PREFIX="uxptools-${INST_KEY}"
LEGACY_PREFIX="uxp-${INST_KEY}"
USER_UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

run_root() {
  if [[ "$(id -u)" -eq 0 ]]; then
    bash -c "$1"
  elif command -v sudo >/dev/null 2>&1; then
    sudo -v
    sudo bash -c "$1"
  elif command -v pkexec >/dev/null 2>&1; then
    pkexec bash -c "$1"
  else
    echo "remove: need root (sudo or pkexec)" >&2
    exit 1
  fi
}

echo ">> removing system units $PREFIX-* (and legacy $LEGACY_PREFIX-*)"

run_root "
set -euo pipefail
shopt -s nullglob
for u in /etc/systemd/system/${PREFIX}-*.service /etc/systemd/system/${LEGACY_PREFIX}-*.service; do
  bn=\$(basename \"\$u\")
  systemctl disable --now \"\$bn\" 2>/dev/null || true
  rm -f \"\$u\"
  echo \"removed \$bn\"
done
systemctl daemon-reload
"

# Also clean leftover user units from older installs
if [[ -d "$USER_UNIT_DIR" ]]; then
  shopt -s nullglob
  for u in "$USER_UNIT_DIR"/${PREFIX}-*.service "$USER_UNIT_DIR"/${LEGACY_PREFIX}-*.service; do
    bn="$(basename "$u")"
    systemctl --user disable --now "$bn" 2>/dev/null || true
    rm -f "$u"
    echo "removed user unit $bn"
  done
  systemctl --user daemon-reload 2>/dev/null || true
fi

# bare down cleans transient user units from make up
if [[ "$MODE" == "bare" ]] && python3 -c 'import uxp.lifecycle.bare' 2>/dev/null; then
  python3 -m uxp.lifecycle.bare down "$ROOT" 2>/dev/null || true
fi

echo "removed services for $NAME"
echo "OK $PREFIX"
