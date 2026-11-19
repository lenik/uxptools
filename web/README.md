# uxp web

Web console for **monitor** (uxplocal) and **diagnose** (uxpserv).

- **web** (Vite/React): port **4499**
- **backend** (Express API): port **2499**

Consumes structured JSON from `uxp.report` / `uxpmon --json` / `uxpdiag --json`.
WorldMan themes (Minor → Vibe → Country; default `light-moe-girl`).

## Dev

```bash
cd web
pnpm install
pnpm dev
# web      http://127.0.0.1:4499
# backend  http://127.0.0.1:2499
```

## Production

```bash
pnpm build
UXP_REPO=/path/to/uxpsetup pnpm start   # serves dist + API on :2499
```

## Report CLIs

```bash
uxpmon --json [--all] [CODE]
uxpdiag --json [CODE]
uxpdiag --list-remotes [--json]
python -m uxp.report local|serv|remotes
```

## API

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/instances` | list local/serv names |
| GET | `/api/remotes` | remotes from local instance dirs |
| GET | `/api/mon` | all uxplocal report JSON |
| GET | `/api/mon/:code` | one local report |
| GET | `/api/diag/:code?host=&user=` | serv report |
| POST | `/api/life/:name/:action` | up/down/restart/status/logs |
| POST | `/api/nft/:name/:action` | nftconf helpers |
| POST | `/api/probe/:code` | multi-target probe via SOCKS |
