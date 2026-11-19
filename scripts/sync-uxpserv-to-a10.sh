#!/bin/bash
# Sync slim uxp helper + uxpserv.1 to a10 (docker pull from s1 zot).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${A10_HOST:-a10}"
INSTANCE_ROOT="${INSTANCE_ROOT:-/home/instance}"
REMOTE_UXP="${REMOTE_UXP:-/home/instance/uxp}"
REMOTE_SERV="${REMOTE_SERV:-/home/instance/uxpserv.1}"
ZOT_PUBLIC="${ZOT_HOST:-115.230.127.131:2828}"

ssh -o BatchMode=yes "$HOST" "mkdir -p '$REMOTE_UXP' '$REMOTE_SERV'"

echo "→ $HOST:$REMOTE_UXP/scripts"
rsync -a --delete \
  --exclude '__pycache__/' \
  "$ROOT/scripts/" "$HOST:$REMOTE_UXP/scripts/"

echo "→ $HOST:$REMOTE_SERV"
rsync -a --delete \
  --exclude 'log/' \
  --exclude '.run/' \
  "$INSTANCE_ROOT/uxpserv.1/" "$HOST:$REMOTE_SERV/"

ssh -o BatchMode=yes "$HOST" bash -s <<EOF
set -euo pipefail
f="$REMOTE_SERV/.env"
touch "\$f"
grep -q '^REPO=' "\$f" 2>/dev/null || echo "REPO=" >>"\$f"
grep -q '^IMAGE=' "\$f" 2>/dev/null || echo "IMAGE=" >>"\$f"
grep -q '^REGISTRY=' "\$f" 2>/dev/null || echo "REGISTRY=" >>"\$f"
grep -q '^NETWORK_MODE=' "\$f" 2>/dev/null || echo "NETWORK_MODE=host" >>"\$f"
sed -i \
  -e "s|^REPO=.*|REPO=$REMOTE_UXP|" \
  -e "s|^IMAGE=.*|IMAGE=$ZOT_PUBLIC/uxpserv:1.0|" \
  -e "s|^REGISTRY=.*|REGISTRY=$ZOT_PUBLIC|" \
  -e "s|^NETWORK_MODE=.*|NETWORK_MODE=host|" \
  "\$f"
EOF

echo "synced. On $HOST: docker pull $ZOT_PUBLIC/uxpserv:1.0 && make -C $REMOTE_SERV up"
