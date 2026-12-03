# uxptools architecture

## Product

**uxptools** configures and operates multi-tier proxy instances. Tools do **not** implement proxy protocols; they generate config, deploy, monitor, and diagnose.

| Entry | Role |
|-------|------|
| `uxpsetup` | wxPython GUI setup / uninstall (`-b` → batch like `uxpinstall`, `-u` uninstall mode) |
| `uxpinstall` | CLI setup / deploy / **uninstall** (`-u`) |
| `uxpmon` | Monitor **uxplocal** (`CODE` → `/home/instance/uxplocal.CODE`) |
| `uxpdiag` | Diagnose **uxpserv** (`CODE` → `/home/instance/uxpserv.CODE`) |
| `web/` | Node/React console — web :4499 + backend :2499 ([web/](../web/)) |

Shared library: `uxp/`. Skeletons: `template/{uxplocal,uxpserv}/`.

## Bare ≈ Docker image

**`MODE=bare` runs the same stack as [`docker/uxpserv/Dockerfile`](../docker/uxpserv/Dockerfile)** (ss-server + v2ray-plugin + xray + same `conf/`), on the host via user systemd instead of the container entrypoint.

Bare needs **extra environment checks** and conflict resolution (default `shadowsocks-libev` unit, port clashes, `nft` PATH, cloud firewall, Reality `dest`, small-RAM → prefer bare). See [bare-vs-docker.md](bare-vs-docker.md).

## Instances

Live under `/home/instance/` only:

| Path | Runtime |
|------|---------|
| `uxpserv.<suffix>` | `MODE=docker` compose **or** `MODE=bare` user systemd + **nftconf** |
| `uxplocal.<suffix>` | `MODE=docker` **or** `MODE=bare` (ss-local/xray/proxy-router) **or** `MODE=win32` (Windows + `runtime/win32`) |
| `backup/<ts>-<name>/` | Before regenerate/overwrite |

Docker instances are **not** wrapped in systemd. Same Makefile API: `prepare up down restart status logs` (+ `nft` on serv).

Windows local clients: [`docs/win32-uxplocal.md`](win32-uxplocal.md) — bare PE via **`port/win32/setup.msi`** → `C:\Program Files\uxptools` (`runtime`, shared `win32\` helpers from `port/win32`, unpacked `uxp-web\`) + `System32\make.exe`; instances under `C:\home\instance\uxplocal.*` have no private `win32\`. Deploy SCP is a refresh path, not the installer.

OS dependency ports (FreeBSD-style): `port/win32` → PE bins; `port/linux` → CLI + **libxray** + geo/split; `port/xray-core` + `port/{android,ios,macos}` → **libxray** + geo for native apps. See [`docs/native-apps.md`](native-apps.md) — WebView SPA + VPN, not Termux.
`make install` → **10 per-tier OS services** (Windows `services.msc` / Linux systemd system units) + router; one elevation for the batch.

## Channels (10)

Local SOCKS: `PORT_BASE * 10 + tier` (e.g. `5018` → `:50181`–`:50190`). Router: `PORT_BASE * 10` (`:50180`).

Remote listen: `10000 + 527 * tier` (tier4 public front remains `:443`).

| Tier | Remote | Tech | priority |
|------|--------|------|----------|
| 1 | :10527 | SS AEAD | low |
| 2 | :11054 | SS chacha20-ietf-poly1305 | low |
| 3 | :11581 | SS+WS | medium |
| 4 | :443 WSS (:12108 backend) | SS+WSS | high |
| 5 | :12635 | VLESS Reality | high |
| 6 | :13162 | SS2022 (xray) | medium |
| 7 | :13689 | VMess+WS | medium |
| 8 | :14216 | VLESS+WS | high |
| 9 | :14743 | Trojan | high |
| 10 | :15270 | VLESS+gRPC | high |
| R | — | proxy-router on local `PORT_BASE*10` | — |

## Deploy / uninstall

```bash
uxpinstall deploy serv --host jp1 --user lenik2017 --mode bare --suffix 1
uxpinstall deploy local --host lenik-p73 --mode win32               # Windows uxplocal.*
uxpinstall -u --host jp1 --user lenik2017 --mode bare --suffix 1   # or: uninstall serv ...
uxpsetup -b deploy serv --host jp1 --mode bare                     # batch = uxpinstall
uxpsetup -u --host jp1 --mode bare                                 # GUI uninstall mode
```

## Legacy

`client/` + `server/` remain reference material. Do not bind legacy host `:5271`–`:5275` from Docker instances.
