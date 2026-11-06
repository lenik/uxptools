# proxy-router

SOCKS5 front for **youshape / uxp**. Picks a live local backend by priority.

| Backend | Priority |
|---------|----------|
| `:5271` | low |
| `:5272` | medium |
| `:5273` | medium |
| `:5274` | high |
| `:5275` | high |

Healthy **high** preferred; on failure try next band. Health probes SOCKS5 greeting every `--check-interval` seconds.

## Logs (`--log-dir`)

| File | Content |
|------|---------|
| `health.jsonl` | periodic probe: ok, latency_ms, fail_count |
| `events.jsonl` | pick / connect_fail / close per connection |

```bash
python3 proxy_router.py \
  --listen 0.0.0.0:1080 \
  --backends 'low:127.0.0.1:5271,medium:127.0.0.1:5272,medium:127.0.0.1:5273,high:127.0.0.1:5274,high:127.0.0.1:5275' \
  --log-dir /var/log/uxp/proxy-router
```
