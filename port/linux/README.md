# port/linux

Stage a **Linux** client/runtime tree into `runtime/linux/`:

| Component | Output |
|-----------|--------|
| `xray` | `bin/xray` (release PE) + `lib/libxray.so` + `include/xray.h` |
| `geo` | `lib/geo/{geoip,geosite}.dat` |
| `proxy-router` | `lib/proxy-router/` (Python; desktop/bare) |
| `split-*` | `lib/split-{data,proxy,dns}/` |

```bash
make -C port/linux install
```

Native mobile apps use `port/android` / `port/ios` (libxray + geo); this port is for
Linux hosts / future native Linux UI and bare MODE alignment with `vendor/`.
