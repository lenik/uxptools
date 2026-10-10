# ssfail — remote proxy + AcquiSync site

本仓库包含：**本机客户端**、**远端服务端**、**AcquiSync 静态站**、**PowerDNS 区文件**。

## 变量：`REMOTE` / `PORT_BASE`

默认写在仓库根 `.env`：

```bash
REMOTE=kr1
PORT_BASE=527
```

优先级：**shell / `make` 命令行 > `.env` > 内置默认**。  
`$REMOTE` 同时用作 SSH/rsync 主机名、通道名与配置前缀（如 `kr1-5275`、`~/.ss/xray/kr1-reality-client.json`）。  
本机 SOCKS：`${PORT_BASE}${tier}`（5271…5275）。远端端口：`{1..5}0527`（40527 经 nginx 443）。

```bash
REMOTE=kr1 make install-client
REMOTE=other PORT_BASE=628 make install-client   # 另一台机 / 另一组本地端口
```

## 快速安装（本机）

```bash
make vendor            # 下载 xray 到 vendor/（二进制不入库）
make install           # bins → /usr/bin ；client → ~/.ss
make up                # systemctl --user enable --now ss-local@${REMOTE}-*
TIER=5 make log        # 或 CH=kr1-5275 make log
```

`PREFIX` 默认 `/usr`（需 sudo）。只装配置：`make install-client`。

## 仓库布局

```text
.env                    REMOTE / PORT_BASE 默认
mk/env.mk               Make 加载规则（shell 优先）
client/
  tiers/{1..5}.env      密码 / 插件 / Reality（模板）
  xray/reality-client.json.in
  bin/ss-local-run
  bin/ss-local-watch
  systemd/…
                        → make install-client 渲染到 ~/.ss/
                          channels/${REMOTE}-${PORT_BASE}N.env
                          xray/${REMOTE}-reality-client.json
server/                 → make server-install-user（ssh $REMOTE）
  env/*.env
  xray/reality.json
acquisync/              → make deploy-site
dns/                    → make dns-install
vendor/                 → make vendor
```

相关二进制经 `make install-bins` 安装到 **`$(PREFIX)/bin`**（默认 `/usr/bin`）。

## 改密码

密码写在仓库 **`client/tiers/*.env`** 与 **`server/env/*.env`**，**两端必须一致**，改完分别重装/重启。

| 通道（默认 REMOTE=kr1） | 本机 | 远端 |
|-------------------------|------|------|
| `${REMOTE}-5271` … `5274` | `client/tiers/{1..4}.env` → `PASSWORD=` | `server/env/{10527,20527,30527,40527}.env` |
| `${REMOTE}-5275` Reality | UUID/密钥见 `reality-client.json.in` | `server/xray/reality.json` |

**SS 通道示例**（tier1 / 10527）：

```bash
sed -i 's/^PASSWORD=.*/PASSWORD=your-new-secret/' client/tiers/1.env
sed -i 's/^PASSWORD=.*/PASSWORD=your-new-secret/' server/env/10527.env

make install-client && systemctl --user restart ss-local@${REMOTE}-5271
make server-install-user
# 或: ssh "$REMOTE" 'systemctl --user restart shadowsocks@10527'
```

约定：`changemeN` 对应 tier N。

**Reality（5275）**：改 `id`（UUID）时同时改 `server/xray/reality.json` 的 `clients[].id` 与 `client/xray/reality-client.json.in` 的 `users[].id`；改密钥对则两边 `privateKey` / `publicKey` / `shortId` 一并更新，然后：

```bash
make install-client && systemctl --user restart ss-local@${REMOTE}-5275
make server-install-user
```

## 连通监控（本机）

`ss-local-watch`（`make up` 时一并启用）只监控当前 `REMOTE`/`PORT_BASE` 前缀下的通道；失败则 `restart`，退避 `15s…600s`，无次数上限。

```bash
make install-client && make up
make watch-log
```

## 通道一览与对比

CH：`${REMOTE}-${PORT_BASE}${tier}`（默认 `kr1-5271`…`kr1-5275`）。

| CH（示例） | 本机 SOCKS | 远端 | 技术 | 吞吐/延迟 | 抗识别 | 抗封锁 | 说明 |
|------------|------------|------|------|-----------|--------|--------|------|
| kr1-5271 | :5271 | :10527 | SS `aes-256-gcm` | ★★★★★ 最高 | ★☆☆☆☆ | ★☆☆☆☆ | 裸 AEAD，易被 DPI 指纹 |
| kr1-5272 | :5272 | :20527 | SS `xchacha20` | ★★★★★ | ★☆☆☆☆ | ★☆☆☆☆ | 同上，算法不同 |
| kr1-5273 | :5273 | :30527 | SS + WS 插件 | ★★★★☆ 略低 | ★★★☆☆ | ★★☆☆☆ | HTTP 伪装，无 TLS |
| kr1-5274 | :5274 | :443 | **WSS**（nginx TLS） | ★★★☆☆ | ★★★★☆ | ★★★★☆ | 走 acquisync.com:443 |
| kr1-5275 | :5275 | :50527 | **VLESS Reality** | ★★★★☆ | ★★★★★ | ★★★★★ | 推荐日常 |

**选用建议**：日常用 `:5275` Reality；已有合法证书用 `:5274` WSS；调试用 `:5271`–`:5272`。

## AcquiSync / DNS / 远端

```bash
make deploy-site          # rsync → $REMOTE
make dns-install          # PowerDNS zone on $REMOTE
make cert-issue           # LE DNS-01 on $REMOTE
make server-install-user  # shadowsocks@* + xray-reality
```

远端主机名即 `$REMOTE`（默认 `kr1`）。单位：`shadowsocks@{10527,20527,30527,40527}` + `xray-reality`（:50527）。

## Makefile 入口

| Target | 作用 |
|--------|------|
| `make install` | PREFIX bins + 渲染 `~/.ss` |
| `make up` / `down` / `restart` / `status` | 本机通道 + watch |
| `TIER=5 make log` | 通道日志 |
| `make dns-install` / `cert-issue` / `deploy-site` | 远端 DNS / 证书 / 站 |
| `make server-install-user` | 远端代理服务 |
