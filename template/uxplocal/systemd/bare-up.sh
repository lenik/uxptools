#!/bin/bash
# Start bare uxplocal from instance dir (ss-local tiers + xray + proxy-router)
set -euo pipefail
ROOT="${1:?instance dir}"
# shellcheck disable=SC1091
[[ -f "$ROOT/.env" ]] && set -a && source "$ROOT/.env" && set +a
PORT_BASE="${PORT_BASE:?}"
NAME="$(basename "$ROOT")"
UNIT_DIR="$ROOT/systemd/generated"
mkdir -p "$UNIT_DIR" "$ROOT/log/proxy-router"

# Prefer python lifecycle if available
if python3 -c 'import uxp.lifecycle.bare' 2>/dev/null; then
  exec python3 -m uxp.lifecycle.bare up "$ROOT"
fi

echo "bare-up: install uxptools (python -m uxp.lifecycle.bare) for full bare support" >&2
echo "falling back: docker mode recommended for local" >&2
exit 1
