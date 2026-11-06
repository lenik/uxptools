#!/bin/sh
# Probe ss_local / xray SOCKS 5271–5275 on the router (run ON ban2).
set -eu
PROBE_URL="${SS_PROBE_URL:-https://www.gstatic.com/generate_204}"
ok=0
fail=0
for p in 5271 5272 5273 5274 5275; do
	code=$(curl -sS --max-time 12 -x "socks5h://127.0.0.1:${p}" \
		-o /dev/null -w '%{http_code}' "$PROBE_URL" 2>/dev/null || echo 000)
	case "$code" in
		2*|3*) echo "ssl/tier :$p  CHECK=ok  http=$code"; ok=$((ok+1)) ;;
		*)     echo "ssl/tier :$p  CHECK=fail http=$code"; fail=$((fail+1)) ;;
	esac
done
echo "summary ok=$ok fail=$fail"
[ "$fail" -eq 0 ]
