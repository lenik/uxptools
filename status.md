# Project status — uxptools

Last updated: 2026-11-19

## Goal

Productize as **uxptools**: configure/deploy/monitor/diagnose only. Instances under `/home/instance/`. Local + remote support `MODE=docker|bare`. Serv uses nftconf (+ cloud firewall when on GCE). Docker not wrapped in systemd.

## Verified (2026-11-19)

| Side | Instance | Notes |
|------|----------|-------|
| **jp1** | `uxpserv.1` bare | user systemd; ports :10527–:50527; GCP rule `uxp-proxy-ports`; Reality `dest=acquisync.com:443` |
| **local** | `uxplocal.4` docker | `REMOTE=jp1` `PORT_BASE=5048` → SOCKS `:50481–5` + router `:50480` — baidu **200** on all |

```bash
./bin/uxpinstall deploy serv --host jp1 --user lenik2017 --mode bare --suffix 1
./bin/uxpinstall create local --suffix 4 --remote jp1 --port-base 5048
make -C /home/instance/uxplocal.4 up
```

## Tools

| Cmd | Target |
|-----|--------|
| uxpsetup | GUI |
| uxpinstall | CLI (`deploy` / `bootstrap` / `create` / …) |
| uxpmon | uxplocal (`--json` structured report) |
| uxpdiag | uxpserv (`--json` / `--list-remotes`) |
| web/ | web :4499 + backend :2499 (WorldMan themes; `/api/remotes`) |
| `python -m uxp.report` | `local` / `serv` / `remotes` JSON |

## Safety

- Never restart/kill host `:5271`–`:5275` or legacy `:1080` if used by `ss-local-watch`.
