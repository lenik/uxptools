# port/xray-core

Redistributable **Xray-core** as `libxray` for native apps (Android / iOS / macOS).

| Artifact | Buildmode | Used by |
|----------|-----------|---------|
| `libxray.so` | `c-shared` | Android JNI |
| `libxray.a` + `libxray.h` | `c-archive` | iOS / macOS |

Pinned version matches `scripts/fetch-bins.sh` / `port/win32/xray` (`XRAY_VERSION`,
default `v25.9.11`). Source is cloned into `work/Xray-core` and `replace`d from
[`mobile/`](mobile/).

```bash
make -C port/xray-core fetch
make -C port/xray-core linux-test   # host smoke .so
make -C port/xray-core android      # needs ANDROID_NDK_HOME
make -C port/xray-core ios          # needs Xcode
```

C ABI: [`mobile/xray.h`](mobile/xray.h) — `xray_start(json_path)`, `xray_stop()`, …
Xray-core is MPL-2.0; this wrapper and uxptools redistributables follow the repo
[`LICENSE`](../../LICENSE) (AGPL-3 + anti-AI). Ship Xray license notices with the
app.
