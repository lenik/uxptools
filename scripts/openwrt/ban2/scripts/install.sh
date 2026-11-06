#!/bin/sh
# Install ssfail OpenWrt bits onto the running router (execute on router, or via ssh).
# Env: ROOT=repo/openwrt  (set by Makefile)
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo "openwrt install from $ROOT"

# packages for tiers 3–5 (skip opkg update — slow/unreliable on WAN; install if already indexed)
if command -v opkg >/dev/null; then
	opkg install shadowsocks-libev-ss-server xray-core 2>/dev/null || true
fi

# v2ray-plugin (not in official feeds) — expect binary shipped or already present
if [ -x "$ROOT/files/usr/bin/v2ray-plugin" ]; then
	cp -f "$ROOT/files/usr/bin/v2ray-plugin" /usr/bin/v2ray-plugin
	chmod 755 /usr/bin/v2ray-plugin
	ln -sf v2ray-plugin /usr/bin/ss-v2ray-plugin
fi
command -v v2ray-plugin >/dev/null || echo "WARN: v2ray-plugin missing — copy arm64 binary to files/usr/bin/" >&2
command -v xray >/dev/null || echo "WARN: xray missing" >&2
command -v ss-server >/dev/null || echo "WARN: ss-server missing" >&2

# hosts: kr1
sh "$ROOT/scripts/merge-hosts.sh" "$ROOT/files/etc/hosts.ssfail"
grep -E '[[:space:]]kr1([[:space:]]|$)' /etc/hosts || { echo "ERROR: kr1 not in hosts" >&2; exit 1; }

# xray: single merged config (multi-file merge drops the socks inbound)
mkdir -p /etc/xray
cp -f "$ROOT/files/etc/xray/config.json" /etc/xray/config.json
cp -f "$ROOT/files/etc/xray/reality-client.json" /etc/xray/reality-client.json
cp -f "$ROOT/files/etc/xray/reality-server.json" /etc/xray/reality-server.json
if [ -f /etc/config/xray ]; then
	uci set xray.enabled.enabled='1'
	uci -q delete xray.config.conffiles
	uci add_list xray.config.conffiles='/etc/xray/config.json'
	uci commit xray
fi
# dnsmasq must see /etc/hosts (short name kr1)
/etc/init.d/dnsmasq restart 2>/dev/null || true

# luci-app-hosts
LUCI_SRC="$ROOT/luci-app-hosts"
if [ -d "$LUCI_SRC/htdocs" ]; then
	cp -a "$LUCI_SRC/htdocs/luci-static/resources/view/hosts" /www/luci-static/resources/view/ 2>/dev/null || {
		mkdir -p /www/luci-static/resources/view
		cp -a "$LUCI_SRC/htdocs/luci-static/resources/view/hosts" /www/luci-static/resources/view/
	}
fi
if [ -d "$LUCI_SRC/root" ]; then
	cp -a "$LUCI_SRC/root/usr/share/luci/menu.d/." /usr/share/luci/menu.d/
	cp -a "$LUCI_SRC/root/usr/share/rpcd/acl.d/." /usr/share/rpcd/acl.d/
fi
rm -f /tmp/luci-indexcache /tmp/luci-modulecache/* 2>/dev/null || true
/etc/init.d/rpcd restart 2>/dev/null || true
/etc/init.d/uhttpd restart 2>/dev/null || true

# sss + ss_local + DNS-via-tunnel (critical) + optional redir
mkdir -p /etc/ssfail /etc/nftables.d
if [ -f "$ROOT/files/etc/ssfail/china_ip4.list" ]; then
	cp -f "$ROOT/files/etc/ssfail/china_ip4.list" /etc/ssfail/china_ip4.list
fi
# LAN → kr1 via s1 jump needs SNAT (see 91-ssfail-kr1-snat.nft)
if [ -f "$ROOT/files/etc/nftables.d/91-ssfail-kr1-snat.nft" ]; then
	cp -f "$ROOT/files/etc/nftables.d/91-ssfail-kr1-snat.nft" /etc/nftables.d/
	fw4 reload 2>/dev/null || /etc/init.d/firewall reload 2>/dev/null || true
fi
sh "$ROOT/scripts/uci-sss.sh"
sh "$ROOT/scripts/uci-dns-tunnel.sh"
sh "$ROOT/scripts/update-china-ip.sh" /etc/ssfail/china_ip4.txt
sh "$ROOT/scripts/uci-redir.sh"

/etc/init.d/shadowsocks-libev restart 2>/dev/null || true
/etc/init.d/xray restart 2>/dev/null || true

echo "install done. LuCI: Network → Hosts. Test: $ROOT/scripts/test-sss.sh"
echo "redir: sss3; China bypass: /etc/ssfail/china_ip4.txt"
