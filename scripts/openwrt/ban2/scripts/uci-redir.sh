#!/bin/sh
# Transparent redir via sss3; bypass China + private (dst_ips_bypass_file).
set -eu
CHINA_FILE="${CHINA_FILE:-/etc/ssfail/china_ip4.txt}"

# Ensure china list exists
if [ ! -s "$CHINA_FILE" ]; then
	ROOT="$(cd "$(dirname "$0")/.." && pwd)"
	sh "$ROOT/scripts/update-china-ip.sh" "$CHINA_FILE"
fi

# TCP + UDP redir → sss3
uci set shadowsocks-libev.hi=ss_redir
uci set shadowsocks-libev.hi.disabled='0'
uci set shadowsocks-libev.hi.server='sss3'
uci set shadowsocks-libev.hi.local_address='0.0.0.0'
uci set shadowsocks-libev.hi.local_port='1100'
uci set shadowsocks-libev.hi.mode='tcp_only'
uci set shadowsocks-libev.hi.timeout='60'
uci set shadowsocks-libev.hi.fast_open='1'
uci set shadowsocks-libev.hi.reuse_port='1'

uci set shadowsocks-libev.hj=ss_redir
uci set shadowsocks-libev.hj.disabled='0'
uci set shadowsocks-libev.hj.server='sss3'
uci set shadowsocks-libev.hj.local_address='0.0.0.0'
uci set shadowsocks-libev.hj.local_port='1101'
uci set shadowsocks-libev.hj.mode='udp_only'
uci set shadowsocks-libev.hj.timeout='60'
uci set shadowsocks-libev.hj.fast_open='1'
uci set shadowsocks-libev.hj.reuse_port='1'

# Rules: unknown dst → forward (proxy); China/private file → bypass
uci set shadowsocks-libev.ss_rules=ss_rules
uci set shadowsocks-libev.ss_rules.redir_tcp='hi'
uci set shadowsocks-libev.ss_rules.redir_udp='hj'
uci set shadowsocks-libev.ss_rules.src_default='checkdst'
uci set shadowsocks-libev.ss_rules.dst_default='forward'
uci set shadowsocks-libev.ss_rules.local_default='bypass'
uci set shadowsocks-libev.ss_rules.dst_ips_bypass_file="$CHINA_FILE"

# clear inline bypass lists (file covers private + CN); keep ifnames
uci -q delete shadowsocks-libev.ss_rules.dst_ips_bypass || true
# ensure LAN/AP ifnames
uci -q delete shadowsocks-libev.ss_rules.ifnames || true
uci add_list shadowsocks-libev.ss_rules.ifnames='br-lan'
uci add_list shadowsocks-libev.ss_rules.ifnames='phy0-ap0'
uci add_list shadowsocks-libev.ss_rules.ifnames='phy1-ap0'

uci commit shadowsocks-libev
echo "uci-redir: hi/hj → sss3; dst_bypass_file=$CHINA_FILE; dst_default=forward"
