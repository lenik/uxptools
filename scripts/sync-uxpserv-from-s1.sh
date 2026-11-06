#!/bin/bash
# Pull s1 /home/instance/uxpserv.1 → project instance/uxpserv.1 (and optional /home/instance/)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${S1_HOST:-s1}"
REMOTE_INST="${REMOTE_INST:-/home/instance/uxpserv.1}"
LOCAL_INST="$ROOT/instance/uxpserv.1"
HOME_INST="${HOME_INST:-/home/instance/uxpserv.1}"

echo "← $HOST:$REMOTE_INST → $LOCAL_INST"
mkdir -p "$LOCAL_INST"
rsync -a --delete \
  --exclude 'log/*.log' \
  "$HOST:$REMOTE_INST/" "$LOCAL_INST/"

# keep REPO relative for in-tree builds
if [[ -f "$LOCAL_INST/.env" ]]; then
  sed -i '/^REPO=\/home\/instance\/youshape/d' "$LOCAL_INST/.env" || true
fi

if [[ -d /home/instance ]]; then
  echo "← also → $HOME_INST"
  mkdir -p "$HOME_INST"
  rsync -a --delete \
    --exclude 'log/*.log' \
    "$HOST:$REMOTE_INST/" "$HOME_INST/"
  if [[ -f "$HOME_INST/.env" ]]; then
    grep -q '^REPO=' "$HOME_INST/.env" 2>/dev/null \
      || echo "REPO=/home/instance/youshape" >>"$HOME_INST/.env"
  fi
fi
echo "done"
