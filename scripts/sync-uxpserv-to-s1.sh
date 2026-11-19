#!/bin/bash
# Sync slim uxp helper + runtime instances to s1 (no full repo tree).
# Images are published separately via `make push` → s1 zot :2828.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${S1_HOST:-s1}"
INSTANCE_ROOT="${INSTANCE_ROOT:-/home/instance}"
REMOTE_UXP="${REMOTE_UXP:-/home/instance/uxp}"
REMOTE_SERV="${REMOTE_SERV:-/home/instance/uxpserv.1}"
REMOTE_L1="${REMOTE_L1:-/home/instance/uxplocal.1}"
REMOTE_L3="${REMOTE_L3:-/home/instance/uxplocal.3}"
ZOT_LOCAL="${ZOT_LOCAL:-127.0.0.1:2828}"

ssh -o BatchMode=yes "$HOST" "mkdir -p '$REMOTE_UXP' '$REMOTE_SERV' '$REMOTE_L1' '$REMOTE_L3'"

echo "→ $HOST:$REMOTE_UXP/scripts"
rsync -a --delete \
  --exclude '__pycache__/' \
  "$ROOT/scripts/" "$HOST:$REMOTE_UXP/scripts/"

sync_inst() {
  local src="$1" dst="$2"
  echo "→ $HOST:$dst"
  rsync -a --delete \
    --exclude 'log/' \
    --exclude '.run/' \
    "$src/" "$HOST:$dst/"
}

sync_inst "$INSTANCE_ROOT/uxpserv.1" "$REMOTE_SERV"
sync_inst "$INSTANCE_ROOT/uxplocal.1" "$REMOTE_L1"
sync_inst "$INSTANCE_ROOT/uxplocal.3" "$REMOTE_L3"

# Point remotes at slim helper + local zot (do not build on s1).
ssh -o BatchMode=yes "$HOST" bash -s <<EOF
set -euo pipefail
fix_env() {
  local f="\$1" repo="\$2" image="\$3"
  touch "\$f"
  grep -q '^REPO=' "\$f" 2>/dev/null || echo "REPO=" >>"\$f"
  grep -q '^IMAGE=' "\$f" 2>/dev/null || echo "IMAGE=" >>"\$f"
  grep -q '^REGISTRY=' "\$f" 2>/dev/null || echo "REGISTRY=" >>"\$f"
  sed -i \
    -e "s|^REPO=.*|REPO=\$repo|" \
    -e "s|^IMAGE=.*|IMAGE=\$image|" \
    -e "s|^REGISTRY=.*|REGISTRY=$ZOT_LOCAL|" \
    "\$f"
}
fix_env "$REMOTE_SERV/.env" "$REMOTE_UXP" "$ZOT_LOCAL/uxpserv:1.0"
fix_env "$REMOTE_L1/.env" "$REMOTE_UXP" "$ZOT_LOCAL/uxplocal:1.0"
fix_env "$REMOTE_L3/.env" "$REMOTE_UXP" "$ZOT_LOCAL/uxplocal:1.0"
# s1 clients: bridge (daemon has bridge:none); locals need REMOTE_IP for extra_hosts
for f in "$REMOTE_L1/.env" "$REMOTE_L3/.env"; do
  grep -q '^NETWORK_MODE=' "\$f" 2>/dev/null || echo "NETWORK_MODE=bridge" >>"\$f"
  sed -i 's|^NETWORK_MODE=.*|NETWORK_MODE=bridge|' "\$f"
done
grep -q '^REMOTE_IP=' "$REMOTE_L1/.env" 2>/dev/null || echo "REMOTE_IP=3.37.84.51" >>"$REMOTE_L1/.env"
sed -i 's|^REMOTE_IP=.*|REMOTE_IP=3.37.84.51|' "$REMOTE_L1/.env"
grep -q '^REMOTE_IP=' "$REMOTE_L3/.env" 2>/dev/null || echo "REMOTE_IP=39.99.228.3" >>"$REMOTE_L3/.env"
sed -i 's|^REMOTE_IP=.*|REMOTE_IP=39.99.228.3|' "$REMOTE_L3/.env"
EOF

echo "synced. On $HOST: docker pull $ZOT_LOCAL/uxpserv:1.0 && make -C $REMOTE_SERV up"
echo "         docker pull $ZOT_LOCAL/uxplocal:1.0 && make -C $REMOTE_L1 up && make -C $REMOTE_L3 up"
