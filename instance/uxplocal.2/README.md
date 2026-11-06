# uxplocal.2

→ **uxpserv.1@s1**. Configure ports in `.env` only:

```bash
PORT_BASE=5028                 # → SOCKS :50281–:50285, router :50280
REMOTE=115.230.127.131         # s1 IP (hostname may fail in container DNS)
```

```bash
cp -n .env.example .env
make build && make up
# s1 is CN — smoke with a CN-reachable URL
curl -x socks5h://127.0.0.1:50281 https://www.baidu.com -o /dev/null -w '%{http_code}\n'
```

| Tier | Port | Remote (from tiers/) |
|------|------|----------------------|
| 1–3,5 | `${PORT_BASE}{tier}` | s1 `:1/2/3/50527` |
| 4 | `${PORT_BASE}4` | acquisync.com:443 (WSS) |
| R | `${PORT_BASE}0` | proxy-router |

Does not bind legacy `:527x`. Same scheme on **fl**.
