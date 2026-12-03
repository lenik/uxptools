# uxp web

Web console for **monitor** (uxplocal) and **diagnose** (uxpserv).

- **web** (Vite/React): port **4499** (dev)
- **backend** (Express API): port **2499**
- **Electron (Windows)**: unpacked `uxp-web/` → `C:\Program Files\uxptools\uxp-web\` (after setup.msi / `deploy web`)

Consumes structured JSON from `uxp.report` / `uxpmon --json` / `uxpdiag --json`.

## Dev

```bash
cd web
pnpm install
pnpm dev
# web      http://127.0.0.1:4499
# backend  http://127.0.0.1:2499
```

## Production (Node)

```bash
pnpm build
UXP_REPO=/path/to/uxptools pnpm start   # serves dist + API on :2499
```

## Electron Windows (unpacked — fast start)

```bash
pnpm dist:win                            # web/release/win-unpacked/
./bin/uxpinstall deploy web --host lenik-p73
# → C:\Program Files\uxptools\uxp-web\ + Start Menu\uxptools\uxp-web
```

Or place `win-unpacked/` (or rename to `uxp-web/`) next to `port/win32/setup.msi` /
`packages/` so install-payload copies it into Program Files.
(`pnpm dist:portable` still builds a single-file `.exe` if needed, but startup is slower.)

Env (`Program Files\uxptools\.env`):

```
UXP_INSTANCE_ROOT=C:/home/instance
UXP_REPO=C:/Program Files/uxptools
UXP_RUNTIME=C:/Program Files/uxptools/runtime/win32
UXP_PYTHON=python
UXP_BACKEND_PORT=2499
```

Requires system Python + `UXP_REPO` (deploy local already pushes `uxp` there).

## Report CLIs

```bash
uxpmon --json [--all] [CODE]
uxpdiag --json [CODE]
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
