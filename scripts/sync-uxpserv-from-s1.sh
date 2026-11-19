#!/bin/bash
# Pull s1 /home/instance/uxpserv.1 → $INSTANCE_ROOT/uxpserv.1
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${S1_HOST:-s1}"
REMOTE_INST="${REMOTE_INST:-/home/instance/uxpserv.1}"
INSTANCE_ROOT="${INSTANCE_ROOT:-/home/instance}"
HOME_INST="${HOME_INST:-$INSTANCE_ROOT/uxpserv.1}"

echo "← $HOST:$REMOTE_INST → $HOME_INST"
mkdir -p "$HOME_INST"
rsync -a --delete \
  --exclude 'log/*.log' \
  "$HOST:$REMOTE_INST/" "$HOME_INST/"

# Prefer local repo path for builds on this machine
if [[ -f "$HOME_INST/.env" ]]; then
  grep -q '^REPO=' "$HOME_INST/.env" 2>/dev/null \
    || echo "REPO=$ROOT" >>"$HOME_INST/.env"
  sed -i \
    -e "s|^REPO=.*|REPO=$ROOT|" \
    -e 's|^IMAGE=127\.0\.0\.1:2828/uxpserv:1\.0|IMAGE=uxpserv:1.0|' \
    -e 's|^IMAGE=115\.230\.127\.131:2828/uxpserv:1\.0|IMAGE=uxpserv:1.0|' \
    "$HOME_INST/.env" 2>/dev/null || true
fi
echo "done"
