# Changelog

## 1.1.1 — 2026-11-19

- **Console shell**: fixed rail + scrollable stage; theme/locale in rail footer; no empty top bar; no `:4499/:2499` footer; Monitor/Diagnose lists expand only on click.
- **Brand**: multi-lane → egress mark (proxy/router semantics).
- **Nav**: Ports kept, placed after Diagnose.
- **Monitor / Diagnose / About**: card+table views, locale catalog, About changelog dialog.
- **Metrics**: per-tier PID / process / requests / RX·TX on local and server reports.
- **Tiers 6–10**: xray client render + uxplocal image start; live instances brought up.
- **Logs**: mkdir log/ (no ENOENT); modal log viewer.
- **Ports**: edit live `/home/instance` locals/servers only (not `template/`); JSON-safe API errors.
- **Deploy / Undeploy**: SSE progress dialog with verbose output and ETA.
- **Probe**: SSE progress dialog with live per-target details and ETA.

## 1.1.0 — 2026-11-19

- **Ports UI** (`/ports`): edit server tier listen ports and local `PORT_BASE`; saving a server port updates local `REMOTE_PORT` configs and re-renders.
- **Deploy**: bare `uxpserv.1` upgrade path refreshes template tiers/xray, stops leftover Docker, cleans stale units/ports (`10000+527*tier`).
- **Cleanup**: archived `client/`, `server/`, `mk/`, `scripts/render-client.sh`, root `.env` under `archive/legacy-2026/`; removed repo `instance/` (runtime is `/home/instance` only).
- **Web**: Ports nav; backend `/api/ports` (+ set-server / set-local).

## 1.0.0 — 2026-11-19

- Initial uxptools product packaging (CLI, template, web console, debian).
