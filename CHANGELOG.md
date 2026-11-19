# Changelog

## 1.1.0 — 2026-11-19

- **Ports UI** (`/ports`): edit server tier listen ports and local `PORT_BASE`; saving a server port updates local `REMOTE_PORT` configs and re-renders.
- **Deploy**: bare `uxpserv.1` upgrade path refreshes template tiers/xray, stops leftover Docker, cleans stale units/ports (`10000+527*tier`).
- **Cleanup**: archived `client/`, `server/`, `mk/`, `scripts/render-client.sh`, root `.env` under `archive/legacy-2026/`; removed repo `instance/` (runtime is `/home/instance` only).
- **Web**: Ports nav; backend `/api/ports` (+ set-server / set-local).

## 1.0.0 — 2026-11-19

- Initial uxptools product packaging (CLI, template, web console, debian).
