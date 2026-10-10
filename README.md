# ssfail — kr1 proxy + AcquiSync site

本仓库包含：**本机客户端**、**远端服务端**、**AcquiSync 静态站**、**PowerDNS 区文件**。

## 快速安装（本机）

```bash
make vendor            # 下载 xray 到 vendor/（二进制不入库）
make install           # bins → /usr/bin ；client → ~/.ss（含 reality-client.json）
make up                # systemctl --user enable --now ss-local@*
CH=kr1-5275 make log
```

`PREFIX` 默认 `/usr`（需 sudo）。只装配置：`make install-client`。

## 仓库布局

```text
client/                 → make install-client → ~/.ss/
  channels/*.env
  xray/reality-client.json
  bin/ss-local-run
  bin/ss-local-watch
  systemd/ss-local@.service
  systemd/ss-local-watch.service
server/                 → make server-install-user (kr1)
  env/*.env
  xray/reality.json
  xray/xray-reality.service
acquisync/              → make deploy-site
dns/                    → make dns-install（PowerDNS zone）
vendor/                 → make vendor（xray / ss-v2ray-plugin）
```

相关二进制经 `make install-bins` 安装到 **`$(PREFIX)/bin`**（默认 `/usr/bin`），不再使用 `~/bin`。

## 改密码

密码写在仓库配置里，**两端必须一致**，改完分别重装/重启。

| 通道 | 本机（client） | 远端（server / kr1） |
|------|----------------|----------------------|
| kr1-5271 … 5274 | `client/channels/kr1-527N.env` → `PASSWORD=` | `server/env/{10527,20527,30527,40527}.env` → `PASSWORD=` |
| kr1-5275 Reality | 不走 SS 密码；改 UUID / 密钥见下 | `server/xray/reality.json` + 同步 `client/xray/reality-client.json` |

**SS 通道（5271–5274）示例**（以 5271 / 10527 为例）：

```bash
# 1) 改仓库
sed -i 's/^PASSWORD=.*/PASSWORD=your-new-secret/' client/channels/kr1-5271.env
sed -i 's/^PASSWORD=.*/PASSWORD=your-new-secret/' server/env/10527.env

# 2) 本机生效
make install-client && systemctl --user restart ss-local@kr1-5271

# 3) 远端生效
make server-install-user
# 或 ssh kr1 'systemctl --user restart shadowsocks@10527'
```

约定：`changemeN` 对应 tier N；可按通道改成不同口令。

**Reality（5275）**：改 `id`（UUID）时同时改 `server/xray/reality.json` 的 `clients[].id` 与 `client/xray/reality-client.json` 的 `users[].id`；改密钥对则两边 `privateKey` / `publicKey` / `shortId` 一并更新，然后：

```bash
make install-client && systemctl --user restart ss-local@kr1-5275
make server-install-user   # 重启 xray-reality
```

## 连通监控（本机）

`ss-local-watch`（`make up` 时一并启用）周期性对每个通道做 SOCKS 探测；失败则 `restart` 对应 `ss-local@CH`。

- 退避：`15s → 30s → 60s → … → 600s`（最长 **10 分钟**）
- **无重启次数上限**；探测成功后退避重置
- 环境变量（可选）：`SS_PROBE_URL`、`SS_HEALTHY_INTERVAL`、`SS_BACKOFF_INIT`、`SS_BACKOFF_MAX`

```bash
make install-client && make up
make watch-log          # journalctl -u ss-local-watch
make -C ~/.ss watch-down
```

## 通道一览与对比

端口公式：`local = (REMOTE % 1000)*10 + int(REMOTE / 10000)`  
CH 名：`kr1-<local>`，如 `kr1-5275`。

| CH | 本机 SOCKS | 远端 | 技术 | 吞吐/延迟 | 抗识别 | 抗封锁 | 说明 |
|----|------------|------|------|-----------|--------|--------|------|
| kr1-5271 | :5271 | :10527 | SS `aes-256-gcm` | ★★★★★ 最高 | ★☆☆☆☆ | ★☆☆☆☆ | 裸 AEAD，易被 DPI 指纹 |
| kr1-5272 | :5272 | :20527 | SS `xchacha20` | ★★★★★ | ★☆☆☆☆ | ★☆☆☆☆ | 同上，算法不同 |
| kr1-5273 | :5273 | :30527 | SS + WS 插件 | ★★★★☆ 略低 | ★★★☆☆ | ★★☆☆☆ | HTTP 伪装，无 TLS |
| kr1-5274 | :5274 | :443 | **WSS**（nginx TLS） | ★★★☆☆ | ★★★★☆ | ★★★★☆ | 走 acquisync.com:443，像正常站 |
| kr1-5275 | :5275 | :50527 | **VLESS Reality** | ★★★★☆ | ★★★★★ | ★★★★★ | 伪造 TLS 握手，推荐日常 |

**选用建议**

- 日常 / 高审查：优先 **`:5275` Reality**。
- 已有合法证书、希望流量完全落在 443 站点路径：**`:5274` WSS**。
- 内网调试 / 测速：`:5271`–`:5272`。
- `:5273` 作过渡；不如 4/5 抗封锁。

**性能直觉（同机同链路）**

- 裸 SS ≈ 基线；WS/WSS 多一跳代理与封装，CPU/延迟略增。
- Reality（Vision）通常接近直连 TLS，明显好于多层 mux WS。
- WSS 经 nginx 反代，多一次本机 proxy，重负载下略逊 Reality。

## AcquiSync 网站

- 代码：`acquisync/web`
- 部署：`/home/instance/acquisync.1` → `127.0.0.1:4511`
- 前端：`nginx.1` 将 `acquisync.com` / `www` / `ww` 的 80/443 转到 `:4511`
- WSS：`/api/sync/stream` → `127.0.0.1:40527`

```bash
make deploy-site
```

## DNS（Namecheap NS → kr1 PowerDNS）

NS 已指向 `ns*.lenik.net`（kr1 pdns.1）。装区：

```bash
make dns-install
# 等价：ssh kr1 'bash ssfail-dns/install-zone.sh'
```

签发证书（DNS-01 / rfc2136）：

```bash
make cert-issue
```

## 远端（kr1）

本机需先把二进制装到 PREFIX（在 kr1 上也执行一次 `make install-bins`，或 rsync `vendor/` 后安装）：

```bash
# on kr1, from synced tree or:
make server-install-user
```

单位：`shadowsocks@{10527,20527,30527,40527}` + `xray-reality`（:50527）。

## Makefile 入口

| Target | 作用 |
|--------|------|
| `make install` | PREFIX bins + `~/.ss`（含 reality-client） |
| `make up` / `down` / `restart` / `status` | 本机通道 + watch |
| `CH=kr1-5275 make log` | 通道日志 |
| `make -C ~/.ss watch-log` | 监控日志 |
| `make dns-install` | PowerDNS 区 |
| `make cert-issue` | Let’s Encrypt |
| `make server-install-user` | 远端服务 |
| `make deploy-site` | 静态站 |
