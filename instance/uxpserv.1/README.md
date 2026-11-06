# uxpserv.1

Remote youshape instance: 5 proxy services.

```bash
cp -n .env.example .env
make build
make up
```

| Port | Service |
|------|---------|
| 10527 | SS AEAD |
| 20527 | SS xchacha |
| 30527 | SS+WS |
| 40527 | SS+WS (loopback; nginx TLS in front) |
| 50527 | Xray Reality |

Conf from `conf/tiers/*.env` via `make prepare`.
