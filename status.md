# Project status — youshape / uxp

Last updated: 2026-11-07

## Goal

Dockerize the multi-tier proxy stack (`uxpserv` / `uxplocal`), deploy **uxpserv.1 on s1**, verify from local **uxplocal.2**, then mirror the same layout onto **kr1** (bare-metal, no Docker). Edit sources only in this repo; push to s1 via rsync.

## Port scheme (important)

Legacy `ss-local-watch` owns host **`:5271`–`:5275`** (Cursor/browser). Docker must not bind those.

| Instance | Host SOCKS | Host router | REMOTE |
|----------|------------|-------------|--------|
| `uxplocal.1` (→ kr1) | `:50181`–`:50185` | `:50180` | kr1 |
| `uxplocal.2` (→ s1) | `:50281`–`:50285` | `:50280` | s1 IP |
| same on **fl** | same numbers | same | per TARGET |

Default compose uses **`network_mode: host`**. Set only `PORT_BASE` in `instance/*/.env` (router defaults to `${PORT_BASE}0`). Bridge publish is optional (`docker-compose.bridge.yml`) but docker-proxy breaks plugin/xray SOCKS.

**Legacy (not Docker):** `client/`, `server/`, root `.env` (`PORT_BASE=527`) — systemd/`~/.ss` path still running on this host for Cursor/browser.

## Done

### Repo layout
- `instance/{uxpserv.1,uxplocal.1,uxplocal.2}` — deployable instances
- `docker/{uxpserv,uxplocal}` — images (`BASE_IMAGE=b4f-debian:bookworm`)
- `subprojects/proxy-router` — SOCKS priority failover
- `scripts/sync-uxpserv-to-s1.sh` / `sync-uxpserv-from-s1.sh`
- OpenWrt ban2 helpers under `scripts/openwrt/ban2/`

### s1 — uxpserv.1 (OK)
| Item | Value |
|------|--------|
| Host path | `/home/instance/uxpserv.1` |
| Build context | `/home/instance/youshape` |
| Image | `uxpserv:1.0` (bookworm) |
| Listening | `:10527` `:20527` `:30527` `:40527`(127.0.0.1) `:50527` |

```bash
./scripts/sync-uxpserv-to-s1.sh
ssh s1 'make -C /home/instance/uxpserv.1 build up'
./scripts/sync-uxpserv-from-s1.sh
```


### fl — uxplocal.1 + uxplocal.2 (2026-11-07)

| Path | Value |
|------|--------|
| Host | `fl` (`flower-pc`) |
| Paths | `/home/instance/uxplocal.{1,2}` + build context `/home/instance/youshape` |
| Image | `uxplocal:1.0` (docker save/load from build host; registry TLS timed out) |

| Instance | REMOTE | Ports | proxy-router |
|----------|--------|-------|--------------|
| uxplocal.1 | kr1 | `:50181`–`:50185`, `:50180` | **OK via `docker exec`** (`:50180` → baidu 200) |
| uxplocal.2 | s1 `115.230.127.131` | `:50281`–`:50285`, `:50280` | **OK via `docker exec`** (`:50280` → baidu 200; picks high `:50285`) |

Host-side curl on fl: `:50281`/`:50282`/`:50181` OK; plugin/Reality/router ports still flaky from host netns (same class of issue as the build host). Prefer `docker exec` for full matrix checks.

### Local — uxplocal.2 → s1 (in progress)
- Container `uxplocal.2` Up, host-net on **5028x** (527x PIDs unchanged).
- Conf `REMOTE=115.230.127.131`, `PORT_BASE=5028`, router `50280`.
- **Verified from host:** `:50281` `:50282` → baidu 200 / 1.1.1.1 301.
- **Verified via `docker exec`:** `:50283` `:50285` `:50280` also baidu 200.
- **Host curl to `:50283`/`:50285`/`:50280` still flaky** (TLS EOF / empty reply) — same ports work inside the container; investigate next (not a 527x conflict).
- `:50284` WSS via acquisync.com — not green yet.
- Smoke tests must use CN-reachable URLs (s1 egress cannot reach google).


### Fix — uxplocal.1 :50184 / :50185 (2026-11-07)

Root cause for **:50184** (WSS): kr1 `nginx.1` was down (system nginx held :80; :443 closed), and `up.sh` re-rendered `front.conf` **after** `patch-nginx-front.py`, wiping `/api/sync/stream` → 40527. Fixed by starting `nginx.1`, patching after render, reloading. Host curl/Chrome to `:50184` now 200.

**:50185** (Reality): tunnel OK once remote path healthy; host curl/Chrome to `:50185` → baidu 200. Router `:50180` also 200.

## Open / next

1. Finish host-side verification for 50283 / 50285 / 50280 (and 50284 acquisync).
2. Keep s1 in sync after local edits (`sync-uxpserv-to-s1.sh` → rebuild → optional pull-back).
3. **kr1 bare-metal** after s1 path is fully green — install same process set as `docker/uxpserv/entrypoint.sh`; point `uxplocal.1` (`REMOTE=kr1`, ports 5018x).
4. Housekeeping: root `README.md` / `docs/architecture.md` still mention trixie/527; update to bookworm + 5018x/5028x.

## Safety rules

- **Never** restart/kill host `:5271`–`:5275` or legacy `:1080` if used by `ss-local-watch`.
- Do not edit sources on s1; treat `/home/instance/youshape` as sync target only.
- Prefer `make -C instance/uxplocal.2 down/up` (only touches 5028x).

## Quick commands

```bash
# s1 server
./scripts/sync-uxpserv-to-s1.sh
ssh s1 'make -C /home/instance/uxpserv.1 build up'
./scripts/sync-uxpserv-from-s1.sh

# local client → s1 (5028x only)
make -C instance/uxplocal.2 prepare up status
curl -x socks5h://127.0.0.1:50281 https://www.baidu.com -o /dev/null -w '%{http_code}\n'
```
