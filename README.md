# youshape (uxp)

Dockerized multi-tier proxy (**uxpserv** / **uxplocal**) + AcquiSync + OpenWrt helpers.

Base image: `b4f-debian:bookworm` (override `REGISTRY` / `BASE_IMAGE`).

## Quick start (local)

```bash
make vendor
make build
cp -n instance/uxplocal.2/.env.example instance/uxplocal.2/.env
make -C instance/uxplocal.2 up
# uxplocal.2 → s1: host SOCKS :50281–:50285 , router :50280
# uxplocal.1 → kr1: host SOCKS :50181–:50185 , router :50180
# never binds legacy :5271–:5275
```

## Server instance

```bash
cp -n instance/uxpserv.1/.env.example instance/uxpserv.1/.env
make -C instance/uxpserv.1 build up
# listens :10527 :20527 :30527 :40527 :50527
```

## Layout

| Path | Role |
|------|------|
| `instance/uxplocal.1` | → kr1; host `:50181`–`:50185` + `:50180` |
| `instance/uxplocal.2` | → s1; host `:50281`–`:50285` + `:50280` |
| `instance/uxpserv.1` | remote 5× services |
| `subprojects/proxy-router` | priority failover + JSONL logs |
| `subprojects/acquisync` | site |
| `subprojects/luci-app-hosts` | LuCI hosts editor |
| `docker/` | image build |
| `scripts/openwrt/ban2` | ban2 install / DNS-tunnel / redir |
| `vendor/` | `make vendor` binaries |
| `docs/` | design notes |

See [docs/architecture.md](docs/architecture.md).

## Channels

Remote ports fixed (`:10527`…`:50527`). Local host ports are per-instance (`5018x` / `5028x`):

| Tier | uxplocal.1 | uxplocal.2 | Remote | Tech | router priority |
|------|------------|------------|--------|------|-----------------|
| 1 | :50181 | :50281 | :10527 | SS AEAD | low |
| 2 | :50182 | :50282 | :20527 | SS xchacha | medium |
| 3 | :50183 | :50283 | :30527 | SS+WS | medium |
| 4 | :50184 | :50284 | :443 WSS | SS+WSS | high |
| 5 | :50185 | :50285 | :50527 | Reality | high |
| R | :50180 | :50280 | — | proxy-router | — |

Passwords live in `instance/*/conf/tiers/` (keep in sync across serv/local).

## OpenWrt (ban2)

```bash
make openwrt-install
make openwrt-test
```

## Config source of truth

| Path | Role |
|------|------|
| `instance/*/.env` | **active** — `REMOTE`, `PORT_BASE` (→ SOCKS `:${PORT_BASE}1..5`, router `:${PORT_BASE}0`) |
| `instance/*/conf/tiers/` | passwords / plugin / remote port overrides |
| `client/`, `server/`, root `.env` | **legacy** systemd → `~/.ss` / bare install; not used by Docker |

Rendered `conf/ssl*.json` contain concrete ports — regenerate with `make prepare`, do not hand-edit.
