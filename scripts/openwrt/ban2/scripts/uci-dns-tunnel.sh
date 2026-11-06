#!/bin/sh
# DNS path (critical): dnsmasq → UDP :5353 → udp2tcp → ss-tunnel TCP :15353 → sss3 → 8.8.8.8
# Never point dnsmasq at ISP/public resolvers for LAN.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# binary + init
install -m 0755 "$ROOT/files/usr/bin/ssfail-dns-udp2tcp" /usr/bin/ssfail-dns-udp2tcp
install -m 0755 "$ROOT/files/etc/init.d/ssfail-dns-tcp" /etc/init.d/ssfail-dns-tcp
/etc/init.d/ssfail-dns-tcp enable 2>/dev/null || true

# ss-tunnel: TCP only (v2ray-plugin WS has no UDP)
# anonymous section may already exist
if ! uci -q get shadowsocks-libev.@ss_tunnel[0] >/dev/null; then
	uci add shadowsocks-libev ss_tunnel >/dev/null
fi
uci set shadowsocks-libev.@ss_tunnel[0].disabled='0'
uci set shadowsocks-libev.@ss_tunnel[0].server='sss3'
uci set shadowsocks-libev.@ss_tunnel[0].local_address='127.0.0.1'
uci set shadowsocks-libev.@ss_tunnel[0].local_port='15353'
uci set shadowsocks-libev.@ss_tunnel[0].tunnel_address='8.8.8.8:53'
uci set shadowsocks-libev.@ss_tunnel[0].mode='tcp_only'
uci set shadowsocks-libev.@ss_tunnel[0].timeout='60'
uci commit shadowsocks-libev

# dnsmasq → local bridge only
uci -q delete dhcp.@dnsmasq[0].server || true
uci add_list dhcp.@dnsmasq[0].server='127.0.0.1#5353'
uci set dhcp.@dnsmasq[0].noresolv='1'
uci commit dhcp

/etc/init.d/shadowsocks-libev restart 2>/dev/null || true
sleep 1
/etc/init.d/ssfail-dns-tcp restart 2>/dev/null || true
/etc/init.d/dnsmasq restart 2>/dev/null || true

echo "uci-dns-tunnel: dnsmasq → :5353/udp → ss-tunnel :15353/tcp → sss3"
