#!/bin/sh
# Build dst_ips_bypass list for ss-rules: plain CIDR only (no comments —
# ss-rules.uc splits on whitespace and does not strip # lines).
# Fine-grained CN list (17mon) + private/CGNAT. Seed used if fetch fails.
set -eu
OUT="${1:-/etc/ssfail/china_ip4.txt}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SEED="${CHINA_SEED:-$ROOT/files/etc/ssfail/china_ip4.list}"
[ -s "$SEED" ] || SEED=/etc/ssfail/china_ip4.list
TMP=$(mktemp)
CN=$(mktemp)
trap 'rm -f "$TMP" "$CN"' EXIT

mkdir -p "$(dirname "$OUT")"

write_private() {
	cat >"$TMP" <<'EOF'
0.0.0.0/8
10.0.0.0/8
100.64.0.0/10
127.0.0.0/8
169.254.0.0/16
172.16.0.0/12
192.168.0.0/16
224.0.0.0/4
240.0.0.0/4
EOF
}

fetch() {
	url=$1
	if command -v curl >/dev/null; then
		curl -fsSL --connect-timeout 15 --max-time 120 "$url" >"$CN" && return 0
	fi
	if command -v wget >/dev/null; then
		wget -qO "$CN" --timeout=120 "$url" 2>/dev/null && return 0
		wget -qO "$CN" --no-check-certificate --timeout=120 "$url" 2>/dev/null && return 0
	fi
	return 1
}

write_private
OK=0
for url in \
	'https://cdn.jsdelivr.net/gh/17mon/china_ip_list@master/china_ip_list.txt' \
	'https://raw.githubusercontent.com/17mon/china_ip_list/master/china_ip_list.txt'
do
	if fetch "$url" && grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$' "$CN" >>"$TMP"; then
		n=$(grep -cE '^[0-9]' "$TMP" || echo 0)
		if [ "$n" -gt 20 ]; then
			OK=1
			echo "china-ip: fetched from $url" >&2
			break
		fi
		write_private
	fi
done

if [ "$OK" != 1 ] && [ -s "$SEED" ]; then
	write_private
	grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$' "$SEED" >>"$TMP"
	OK=1
	echo "china-ip: using seed $SEED" >&2
fi

if [ "$OK" != 1 ]; then
	echo "WARN: could not fetch/seed china_ip_list; private ranges only" >&2
fi

n=$(grep -cE '^[0-9]' "$TMP" || echo 0)
mv "$TMP" "$OUT"
chmod 644 "$OUT"
echo "china-ip: wrote $OUT ($n prefixes)"
trap 'rm -f "$CN"' EXIT
