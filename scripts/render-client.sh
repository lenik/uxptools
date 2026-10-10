#!/bin/bash
# Render channel envs + reality client for REMOTE / PORT_BASE into DEST (default ~/.ss).
# Shell environment wins over repo .env (same rules as Make).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:-${SS_HOME:-$HOME/.ss}}"

# Defaults from .env, then allow already-exported shell vars to keep winning
load_dotenv() {
    local f="$ROOT/.env" k v
    [[ -f "$f" ]] || return 0
    while IFS= read -r line || [[ -n "$line" ]]; do
        [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
        k="${line%%=*}"; v="${line#*=}"
        k="$(echo "$k" | xargs)"
        # only set if not already in environment
        if [[ -z "${!k+x}" ]]; then
            export "$k=$v"
        fi
    done < "$f"
}
load_dotenv
REMOTE="${REMOTE:-kr1}"
PORT_BASE="${PORT_BASE:-527}"
SERVER="${SERVER:-4.${REMOTE}.bodz.net}"

mkdir -p "$DEST/channels" "$DEST/xray"

# Drop previous channels for this REMOTE prefix (keep other remotes)
rm -f "$DEST/channels/${REMOTE}-${PORT_BASE}"[1-9].env
rm -f "$DEST/xray/${REMOTE}-reality-client.json"
# legacy unprefixed name from older installs
rm -f "$DEST/xray/reality-client.json"

for tier in 1 2 3 4 5; do
    local_port="${PORT_BASE}${tier}"
    ch="${REMOTE}-${local_port}"
    tierf="$ROOT/client/tiers/${tier}.env"
    [[ -f "$tierf" ]] || { echo "missing $tierf" >&2; exit 1; }

    # shellcheck disable=SC1090
    REMOTE_PORT=""
    REMOTE_PORT_SUFFIX=""
    MODE=""
    PASSWORD=""
    METHOD=""
    PLUGIN=""
    PLUGIN_OPTS=""
    set -a
    # shellcheck source=/dev/null
    source "$tierf"
    set +a

    if [[ -n "${REMOTE_PORT:-}" ]]; then
        rport="$REMOTE_PORT"
    else
        rport="${tier}${REMOTE_PORT_SUFFIX}"
    fi

    {
        echo "# generated — REMOTE=$REMOTE PORT_BASE=$PORT_BASE tier=$tier"
        echo "REMOTE=$REMOTE"
        echo "SERVER=$SERVER"
        echo "LOCAL_PORT=$local_port"
        echo "REMOTE_PORT=$rport"
        [[ -n "${MODE:-}" ]] && echo "MODE=$MODE"
        [[ -n "${PASSWORD:-}" ]] && echo "PASSWORD=$PASSWORD"
        [[ -n "${METHOD:-}" ]] && echo "METHOD=$METHOD"
        [[ -n "${PLUGIN:-}" ]] && echo "PLUGIN=$PLUGIN"
        [[ -n "${PLUGIN_OPTS:-}" ]] && echo "PLUGIN_OPTS=$PLUGIN_OPTS"
        if [[ "${MODE:-}" == "reality" ]]; then
            echo "REALITY_CONFIG=$DEST/xray/${REMOTE}-reality-client.json"
        fi
    } > "$DEST/channels/${ch}.env"
    echo "wrote channels/${ch}.env  (:${local_port} → ${SERVER}:${rport})"
done

# Reality client JSON (tier 5) — reuse ports from generated channel env
local5="${PORT_BASE}5"
# shellcheck disable=SC1090
source "$DEST/channels/${REMOTE}-${local5}.env"
sed -e "s|@LOCAL_PORT@|${LOCAL_PORT}|g" \
    -e "s|@SERVER@|${SERVER}|g" \
    -e "s|@REMOTE_PORT@|${REMOTE_PORT}|g" \
    "$ROOT/client/xray/reality-client.json.in" \
    > "$DEST/xray/${REMOTE}-reality-client.json"
echo "wrote xray/${REMOTE}-reality-client.json"

# Persist effective REMOTE/PORT_BASE for ~/.ss Makefile
cat > "$DEST/.env" <<EOF
REMOTE=$REMOTE
PORT_BASE=$PORT_BASE
EOF
echo "REMOTE=$REMOTE PORT_BASE=$PORT_BASE → $DEST"
