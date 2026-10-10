#!/bin/bash
set -euo pipefail
ROOT="$(cd -- "$(dirname "$0")/.." && pwd)"
if [[ -f "$ROOT/run/http.pid" ]]; then
  kill "$(cat "$ROOT/run/http.pid")" 2>/dev/null || true
  rm -f "$ROOT/run/http.pid"
fi
pkill -f "python3 -m http.server 4511" 2>/dev/null || true
echo "acquisync.1 down"
