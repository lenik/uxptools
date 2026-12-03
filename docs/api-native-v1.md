# Native host HTTP API (v1)

Contract shared by Android / iOS / macOS hosts. Same paths as the Electron
Express backend so [`web/src`](../web/src) works unchanged when
`window.uxpDesktop.apiBase = "http://127.0.0.1:<port>"`.

Default listen: **`127.0.0.1:2499`**.

## Implemented in v1 mobile hosts

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/health` | `{ "ok": true, "native": true, "platform": "android"\|"ios"\|"macos" }` |
| GET | `/api/about` | version, libxray version, license blurb |
| GET | `/api/instances` | `{ "local": [...], "remotes": [] }` — remotes empty on phone |
| GET | `/api/mon` | array of local statuses |
| GET | `/api/mon/:code` | one instance; `?stream=1` SSE: meta → channel → router → done |
| POST | `/api/life/:name/{up,down,restart,status,prepare}` | start/stop Xray (+ VPN) |
| POST | `/api/life/:name/channel/{up,down}` | body `{ "tier": N }` or `{ "router": true }` |
| GET | `/api/sysproxy` | VPN state as `{ enabled, server, platform, supported: true }` |
| POST | `/api/sysproxy` | `{ "enable": bool }` → start/stop VPN |
| GET/PUT | `/api/settings` | proxy_mode / dns_mode / default_node (client.json) |
| POST | `/api/settings/default-node` | set default SOCKS/VPN upstream node |
| POST | `/api/probe/:code` | optional `?stream=1` — SOCKS probe via local ports |

Static UI: hosts also serve Vite `web/dist` at `/` (or load from `file`/`asset`).

## Deferred (desktop-only for now)

`/api/deploy`, `/api/undeploy`, `/api/diag/*`, `/api/nft/*`, `/api/tools/*`,
`/api/ports/*` (edit), `/api/life/*/install|remove` OS services.

Return **501** JSON `{ "ok": false, "error": "not available on native v1" }`.

## Config on device

```text
{filesDir}/uxptools/
  .env / client.json
  uxplocal.1/          # conf/tiers/*.env → compiled to xray.json
  runtime/xray.json    # active Xray config for libxray
```
