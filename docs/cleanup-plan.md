# Unused / legacy paths — removal plan

Inventory after `uxpman` → `web/` rename (2026-11-19). Live instances are under `/home/instance/`; the product path is `template/` + `uxp/` + `web/` + `docker/` + `bin/`.

## Done in 1.1.0

| Path | Action |
|------|--------|
| `client/` | Archived → `archive/legacy-2026/client/` |
| `server/` | Archived → `archive/legacy-2026/server/` |
| `scripts/render-client.sh` | Archived → `archive/legacy-2026/render-client.sh` |
| `mk/` | Archived → `archive/legacy-2026/mk/` |
| Root `.env` | Archived → `archive/legacy-2026/.env` |
| `instance/` | Removed from git. Runtime only at `/home/instance/`. Sync scripts updated. |

Hard-delete `archive/legacy-2026/` after confirming no ops still use `client/bin/ss-local-watch`.

## Keep but do not treat as product source

| Path | Role |
|------|------|
| `vendor/` | Build inputs for Docker images (xray, v2ray-plugin). Required by `make vendor` / Dockerfile `COPY`. |
| `scripts/sync-*.sh`, `push-images-to-zot.sh`, `fetch-bins.sh` | Ops helpers still wired from root `Makefile` (targets `/home/instance`). |
| `scripts/openwrt/` | Separate OpenWrt/ban2 toolkit; not used by uxptools core. Keep as sub-tool or split later. |
| `subprojects/acquisync`, `luci-app-hosts` | Related but not imported by `uxp` package. Keep until ownership is decided. |
| `subprojects/proxy-router` | **Required** — copied into `docker/uxplocal` and used by bare local router. |
| `dns/` | Zone helper for acquisync; optional ops, not core CLI. |
| `debian/` | Packaging for `uxptools` — keep. |

## Already removed / renamed

| Old | New |
|-----|-----|
| `uxpman/` | `web/` |
| `web/server/` | `web/backend/` |
| ports 5173 / 8787 | **4499** / **2499** |
| repo `instance/` | `/home/instance/` only |

## Remaining optional follow-ups

1. Decide fate of `scripts/openwrt/` and `subprojects/{acquisync,luci-app-hosts}` (keep / split repo / archive).
2. Do **not** remove `vendor/`, `template/`, `docker/`, `subprojects/proxy-router`, `web/`.
