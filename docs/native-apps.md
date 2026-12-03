# Native apps (uxp-web alternatives)

Android / iOS (iPhone+iPad) / macOS hosts embed the same React SPA as Electron
`uxp-web`, with a thin native shell: localhost HTTP API + system VPN + **libxray**.

Not Termux. Not a separate `sslocal` on mobile — **Xray only** covers SS / Reality /
WS tiers via outbound JSON.

## Layout

| Path | Role |
|------|------|
| [`app/android`](../app/android) | WebView + `VpnService` + API `:2499` |
| [`app/ios`](../app/ios) | WKWebView + Packet Tunnel + API `:2499` |
| [`app/macos`](../app/macos) | phase 3 (Electron remains supported) |
| [`port/xray-core`](../port/xray-core) | pin + build libxray (`.so` / `.a`) |
| [`port/linux`](../port/linux) | `xray` CLI + libxray + geo + split-* → `runtime/linux/` |
| [`port/android`](../port/android) | `xray` · `geo` · `split-data` · `jni` → `runtime/android/` |
| [`port/ios`](../port/ios) | `xray` · `geo` · `split-data` · `bridge` → `runtime/ios/` |
| [`port/macos`](../port/macos) | `xray` · `geo` · `split-data` → `runtime/macos/` |
| [`docs/api-native-v1.md`](api-native-v1.md) | HTTP routes the SPA expects |

```mermaid
flowchart LR
  SPA[web/dist SPA] --> WV[WebView]
  WV --> API["127.0.0.1:2499"]
  API --> VPN[VpnService / NE]
  VPN --> XR[libxray]
```

## Build overview

```bash
# Shared UI
cd web && pnpm build

# libxray
make -C port/xray-core fetch
make -C port/xray-core linux-test          # host smoke .so
make -C port/android install              # needs ANDROID_NDK_HOME for .so
make -C port/ios install                  # needs Xcode for .a

# Android
make -C app/android assets jni
# then Android Studio / gradlew assembleDebug
```

`window.uxpDesktop.apiBase` must point at the native API (Electron preload /
injected WKUserScript / Android evaluateJavascript).

## VPN vs desktop sysproxy

| Desktop (win32) | Native |
|-----------------|--------|
| WinINET + optional split-proxy | OS VPN (all traffic or routed) |
| Settings proxy_mode | Maps to VPN on/off + Xray routing / geosite |
| Per-tier PE processes | Single in-process Xray |

## Licensing / redistributable Xray

- **uxptools** (this repo, apps, wrapper): AGPL-3.0-or-later with the anti-AI
  supplemental restriction (see `debian/copyright` / project LICENSE).
- **Xray-core** (embedded as libxray): **MPL-2.0** — ship its license/notices with
  the APK/IPA/app bundle; do not strip copyright headers from `port/xray-core/work`.
- Static vs shared: Android prefers **shared** `libxray.so` (JNI); Apple prefers
  **static** `libxray.a`. Same C ABI ([`port/xray-core/mobile/xray.h`](../port/xray-core/mobile/xray.h)).

Server redistributables can reuse the same `port/xray-core` recipes later; v1 is
client-focused.

## Out of scope (v1)

Deploy/SSH/diagnose/nft from the phone; shadowsocks-rust FFI; replacing desktop
win32 `sslocal` processes.
