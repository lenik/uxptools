# uxplocal.1

→ **kr1**. Configure ports in `.env` only:

```bash
PORT_BASE=5018          # → SOCKS :50181–:50185, router :50180
REMOTE=kr1
```

```bash
cp -n .env.example .env
make build && make up
curl -x socks5h://127.0.0.1:50181 https://www.baidu.com -o /dev/null -w '%{http_code}\n'
```

Does not bind legacy `:527x`. Same `PORT_BASE` scheme on **fl**.
