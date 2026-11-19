#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="$(basename "$ROOT")"
PREFIX="uxp-${NAME//./-}"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

shopt -s nullglob
for u in "$UNIT_DIR"/"${PREFIX}"-*.service; do
  systemctl --user disable --now "$(basename "$u")" 2>/dev/null || true
  rm -f "$u"
done
systemctl --user daemon-reload 2>/dev/null || true
echo "bare-down ${NAME} done"
