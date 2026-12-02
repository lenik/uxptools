#!/bin/sh
# Configure shadowsocks-libev remote servers sss0–sss5 (host kr1, not raw IP)
# and ss_local ssl1–ssl5 → local SOCKS 5271–5275.
set -eu

KR1_HOST="${KR1_HOST:-kr1}"

# remotes
uci -q delete shadowsocks-libev.sss0 || true
uci set shadowsocks-libev.sss0=server
uci set shadowsocks-libev.sss0.server="$KR1_HOST"
uci set shadowsocks-libev.sss0.server_port='20527'
uci set shadowsocks-libev.sss0.password='chAngEiT2'
uci set shadowsocks-libev.sss0.method='chacha20-ietf-poly1305'

uci -q delete shadowsocks-libev.sss1 || true
uci set shadowsocks-libev.sss1=server
uci set shadowsocks-libev.sss1.server="$KR1_HOST"
uci set shadowsocks-libev.sss1.server_port='10527'
uci set shadowsocks-libev.sss1.password='chAngEiT1'
uci set shadowsocks-libev.sss1.method='chacha20-ietf-poly1305'

uci -q delete shadowsocks-libev.sss2 || true
uci set shadowsocks-libev.sss2=server
uci set shadowsocks-libev.sss2.server="$KR1_HOST"
uci set shadowsocks-libev.sss2.server_port='20527'
uci set shadowsocks-libev.sss2.password='chAngEiT2'
uci set shadowsocks-libev.sss2.method='chacha20-ietf-poly1305'

uci -q delete shadowsocks-libev.sss3 || true
uci set shadowsocks-libev.sss3=server
uci set shadowsocks-libev.sss3.server="$KR1_HOST"
uci set shadowsocks-libev.sss3.server_port='30527'
uci set shadowsocks-libev.sss3.password='chAngEiT3'
uci set shadowsocks-libev.sss3.method='chacha20-ietf-poly1305'
uci set shadowsocks-libev.sss3.plugin='v2ray-plugin'
uci set shadowsocks-libev.sss3.plugin_opts='mode=websocket;host=www.microsoft.com;path=/c/msdownload'

uci -q delete shadowsocks-libev.sss4 || true
uci set shadowsocks-libev.sss4=server
uci set shadowsocks-libev.sss4.server='acquisync.com'
uci set shadowsocks-libev.sss4.server_port='443'
uci set shadowsocks-libev.sss4.password='chAngEiT4'
uci set shadowsocks-libev.sss4.method='chacha20-ietf-poly1305'
uci set shadowsocks-libev.sss4.plugin='v2ray-plugin'
uci set shadowsocks-libev.sss4.plugin_opts='tls;mode=websocket;host=acquisync.com;path=/api/sync/stream'

# sss5: SS cannot do Reality — disabled placeholder (use xray reality-client)
uci -q delete shadowsocks-libev.sss5 || true
uci set shadowsocks-libev.sss5=server
uci set shadowsocks-libev.sss5.disabled='1'
uci set shadowsocks-libev.sss5.server="$KR1_HOST"
uci set shadowsocks-libev.sss5.server_port='50527'
uci set shadowsocks-libev.sss5.password='chAngEiT5'
uci set shadowsocks-libev.sss5.method='chacha20-ietf-poly1305'

# ss_local ssl1–ssl4 (ssl5 = xray socks)
# Keep legacy unnamed ss_local on 7810 → sss0 if present
for n in 1 2 3 4; do
	uci -q delete shadowsocks-libev.ssl$n || true
	uci set shadowsocks-libev.ssl$n=ss_local
	uci set shadowsocks-libev.ssl$n.disabled='0'
	uci set shadowsocks-libev.ssl$n.server="sss$n"
	uci set shadowsocks-libev.ssl$n.local_address='127.0.0.1'
	uci set shadowsocks-libev.ssl$n.local_port="527$n"
	uci set shadowsocks-libev.ssl$n.timeout='300'
	uci set shadowsocks-libev.ssl$n.mode='tcp_and_udp'
done

# ssl5: disabled ss_local stub (Reality via xray on :5275)
uci -q delete shadowsocks-libev.ssl5 || true
uci set shadowsocks-libev.ssl5=ss_local
uci set shadowsocks-libev.ssl5.disabled='1'
uci set shadowsocks-libev.ssl5.server='sss5'
uci set shadowsocks-libev.ssl5.local_address='127.0.0.1'
uci set shadowsocks-libev.ssl5.local_port='5275'
uci set shadowsocks-libev.ssl5.mode='tcp_and_udp'

uci commit shadowsocks-libev
echo "uci-sss: remotes sss0–sss5 host=$KR1_HOST; ss_local ssl1–ssl4 on 5271–5274"
