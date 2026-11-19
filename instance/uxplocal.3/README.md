# uxplocal.3

→ **uxpserv.1@a10**. Configure ports in `.env` only:

```bash
PORT_BASE=5038                 # → SOCKS :50381–:50385, router :50380
REMOTE=a10
REMOTE_IP=39.99.228.3          # required for bridge / extra_hosts
```

```bash
cp -n .env.example .env
make up
curl -x socks5h://127.0.0.1:50381 https://www.baidu.com -o /dev/null -w '%{http_code}\n'
```

Does not bind legacy `:527x`.
