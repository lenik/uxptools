# Bare vs Docker (uxpserv)

## Same stack

**`MODE=bare` is the same runtime as the Docker image**, just installed on the host OS instead of inside a container.

| Piece | Docker (`docker/uxpserv/Dockerfile`) | Bare (`uxpinstall bootstrap` / deploy) |
|-------|--------------------------------------|----------------------------------------|
| ss-server | `shadowsocks-libev` apt | same package |
| v2ray-plugin | `vendor/ss-v2ray-plugin` → `/usr/local/bin` | same bins scp’d to `/usr/local/bin` |
| xray | `vendor/xray` → `/usr/local/bin` | same |
| config | `/etc/uxp` ← instance `conf/` bind-mount | instance `conf/` on disk |
| process model | entrypoint backgrounds ss/xray | user systemd units `uxp-uxpserv-*` |
| firewall | host still needs ports open | **nftconf** + cloud SG/VPC rules |

Instance layout, tier ports (`10527`…`50527`), rendered `ss-*.json` / `reality-server.json`, and `make prepare|up|down|status|logs` are identical. Docker does **not** wrap systemd; bare uses systemd instead of the container entrypoint.

## Why bare needs more checks

The image ships a clean userspace. On a real host, bootstrap/deploy must:

1. **Packages** — `ss-server`, `make`, `nftables` (`nft` often in `/usr/sbin`; symlink to PATH for `nftconf`).
2. **Vendor bins** — glibc new enough for `ss-v2ray-plugin` (Debian bookworm+; avoid focal-era bases).
3. **User linger** — `loginctl enable-linger` so user units survive logout.
4. **Cloud firewall** — GCE/AWS SG must allow the listen ports; host nft alone is not enough.
5. **Reality `dest`** — must reach a real TLS endpoint (e.g. `acquisync.com:443`). `127.0.0.1:443` fails if no local nginx.

## Known conflicts (auto / manual)

| Conflict | Symptom | Mitigation |
|----------|---------|------------|
| Debian `shadowsocks-libev.service` (LSB default) | Extra ss-server on random port | `systemctl disable --now shadowsocks-libev` during bootstrap |
| Legacy `shadowsocks@` / kr1-style units | Port bind failures on `10527`… | Detect listeners; refuse deploy or stop conflicting units with confirmation |
| Stale `REPO=` in instance `.env` | Remote `make prepare` looks for missing tree | Blank `REPO` on deploy; prepare uses already-rendered `conf/ss-*.json` |
| `nft` not on PATH | `nftconf show` → “nft command not found” | `ln -s /usr/sbin/nft /usr/local/bin/nft` |
| Port already in use | unit fails / flapping | `ss -lntp` preflight in bootstrap |
| Tiny VMs (~1GiB) | Docker OOM | Prefer **bare** on small VPS |

`uxpinstall bootstrap serv` and `deploy --mode bare` encode these checks; see `uxp/deploy/bootstrap.py` and `docs/architecture.md`.
