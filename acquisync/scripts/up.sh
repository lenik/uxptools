#!/bin/bash
set -euo pipefail
ROOT="$(cd -- "$(dirname "$0")/.." && pwd)"
PORT="${1:-4511}"
pkill -f "python3 -m http.server ${PORT}" 2>/dev/null || true
cd "$ROOT/web"
nohup python3 -m http.server "$PORT" --bind 127.0.0.1 \
  >>"$ROOT/logs/http.log" 2>&1 &
echo $! >"$ROOT/run/http.pid"
sleep 0.2
ss -tln | grep -E ":${PORT}\\b" && echo "acquisync.1 up :${PORT}"
