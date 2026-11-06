# youshape (uxp) architecture

Shortcut **uxp**. Docker images based on `b4f-debian:trixie`.

## Containers

| Image | Role |
|-------|------|
| `uxpserv:1.0` | 5 remote proxies (`:10527`…`:50527`) |
| `uxplocal:1.0` | 5 local SOCKS (`:5271`…`:5275`) + **proxy-router** (`:1080`) |

## Repo layout

```text
instance/
  uxpserv.1/     # deployable server instance (Makefile + compose + conf + log)
  uxplocal.1/    # deployable local instance
subprojects/
  acquisync/     # static site
  luci-app-hosts/
  proxy-router/  # priority SOCKS failover + JSONL stats
docker/
  uxpserv/       # Dockerfile + entrypoint
  uxplocal/
scripts/
  openwrt/ban2/  # OpenWrt install / DNS tunnel / redir
  render-*.sh
docs/
vendor/          # xray, ss-v2ray-plugin (make vendor)
```

## proxy-router priorities

| Port | Priority |
|------|----------|
| 5271 | low |
| 5272 | medium |
| 5273 | medium |
| 5274 | high |
| 5275 | high |

Prefer healthy **high**, then medium, then low. Logs: `log/proxy-router/{health,events}.jsonl`.

## Typical flow

```bash
make vendor && make build
make -C instance/uxplocal.1 up    # or: make up-local
# point apps at socks5://127.0.0.1:1080  (router) or :5275 directly
```

Server (on kr1 / REMOTE host):

```bash
make -C instance/uxpserv.1 build up
```
