#!/bin/bash
# Sync youshape sources + uxpserv.1 instance to s1 (edit locally only).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${S1_HOST:-s1}"
REMOTE_REPO="${REMOTE_REPO:-/home/instance/youshape}"
REMOTE_INST="${REMOTE_INST:-/home/instance/uxpserv.1}"

echo "→ $HOST:$REMOTE_REPO (build context)"
ssh -o BatchMode=yes "$HOST" "mkdir -p '$REMOTE_REPO' '$REMOTE_INST'"
rsync -a --delete \
  --exclude '.git/' \
  --exclude '**/log/' \
  --exclude '**/.run/' \
  --exclude 'instance/*/log/' \
  --exclude 'client/' \
  --exclude 'server/' \
  --exclude 'dns/' \
  --exclude 'mk/' \
  --exclude '__pycache__/' \
  "$ROOT/" "$HOST:$REMOTE_REPO/"

echo "→ $HOST:$REMOTE_INST (runtime instance)"
rsync -a --delete \
  --exclude 'log/' \
  --exclude '.run/' \
  "$ROOT/instance/uxpserv.1/" "$HOST:$REMOTE_INST/"

# point instance Makefile at synced repo
ssh -o BatchMode=yes "$HOST" "grep -q '^REPO=' '$REMOTE_INST/.env' 2>/dev/null \
  || echo 'REPO=$REMOTE_REPO' >> '$REMOTE_INST/.env'; \
  sed -i 's|^REPO=.*|REPO=$REMOTE_REPO|' '$REMOTE_INST/.env' 2>/dev/null || \
  echo 'REPO=$REMOTE_REPO' >> '$REMOTE_INST/.env'"

echo "synced. On $HOST: make -C $REMOTE_INST build up"
