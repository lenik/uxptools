# OpenWrt (ban2) — ssfail router bits

```bash
# from repo root
make -C openwrt fetch-plugin   # once: arm64 v2ray-plugin
make -C openwrt install        # OPENWRT_HOST=ban2 (ssh)
make -C openwrt test           # SOCKS 5271–5275 checks on router
```

## Layout

| Path | Role |
|------|------|
| `files/etc/hosts.ssfail` | `3.37.84.51 kr1 4.kr1.bodz.net` (merged into `/etc/hosts`) |
| `scripts/uci-sss.sh` | `sss0`–`sss5` remotes use host **`kr1`** (not raw IP); `ssl1`–`ssl4` → `:5271`–`:5274` |
| `files/etc/xray/` | Reality server `:50527` + client SOCKS `:5275` (address `kr1`) |
| `luci-app-hosts/` | LuCI **Network → Hosts** editor |
| `scripts/install.sh` | packages + hosts + luci + uci + restart |
| `scripts/test-sss.sh` | real-traffic CHECK via local SOCKS |

## luci-app-hosts

- Table editor for `/etc/hosts`
- One address → **multiple names** on the same line
- Live validation: IPv4/IPv6, hostname labels, duplicates
- Preview of serialized hosts syntax before save

## DNS via tunnel（最重要）

```text
LAN → dnsmasq :53 → UDP 127.0.0.1:5353 → ssfail-dns-udp2tcp
     → TCP ss-tunnel :15353 → sss3 (kr1:30527) → 8.8.8.8:53
```

- **禁止**把 dnsmasq 指到运营商/公共 DNS；装完必须仍是 `server=127.0.0.1#5353`
- `sss3` 走 v2ray-plugin（WS）只有 TCP，故用 `ssfail-dns-udp2tcp` 做 UDP→TCP
- 配置脚本：`scripts/uci-dns-tunnel.sh`

## Transparent redir + China bypass

- `ss_redir` `hi` (TCP :1100) / `hj` (UDP :1101) → remote **`sss3`**
- `ss_rules`: `dst_default=forward` (proxy); `dst_ips_bypass_file=/etc/ssfail/china_ip4.txt`
- List = private/CGNAT + [17mon china_ip_list](https://github.com/17mon/china_ip_list)（细粒度；纯 CIDR，ss-rules 不接受 `#` 注释）
- Seed: `files/etc/ssfail/china_ip4.list`（路由器拉不到外网时用）
- Refresh: `sh scripts/update-china-ip.sh`

## ban2 → kr1 不通时

- WAN 直连时常被拦：主机路由 `3.37.84.51/32 → 172.27.1.131`（s1），且 `wg27_1` `allowed_ips` 含 `3.37.84.51/32`
- **LAN 客户端**（本机连 ban2 Wi‑Fi）另需 SNAT：`/etc/nftables.d/91-ssfail-kr1-snat.nft`（源改成 `172.27.1.22`），否则 WG 丢弃转发的 `192.168.16.x` 源地址——表现为 ban2 本机可 `ssh kr1`，底下电脑不行

## Notes

- `sss5` / `ssl5` SS stubs stay disabled — Reality is Xray only (`:5275` client / `:50527` server).
- Hosts editor: IPv4 / IPv6 name uniqueness are separate (`127.0.0.1 localhost` + `::1 localhost` OK).
- Override target: `make -C openwrt install OPENWRT_HOST=root@192.168.16.1`
