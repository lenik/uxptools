# app/android — native uxp (WebView + VPN + libxray)

Desktop **uxp-web** alternative for Android.

- UI: bundled Vite SPA (`web/dist` → assets)
- API: `127.0.0.1:2499` ([docs/api-native-v1.md](../../docs/api-native-v1.md))
- Core: `libxray.so` from [`port/android`](../../port/android) / [`port/xray-core`](../../port/xray-core)
- Tunnel: [`UxpVpnService`](app/src/main/java/net/bodz/uxp/vpn/UxpVpnService.kt)

```bash
# 1) SPA
cd web && pnpm build

# 2) libxray (optional without NDK — stub mode)
export ANDROID_NDK_HOME=…
make -C port/android install
# copy .so into jniLibs if built:
#   runtime/android/lib/arm64-v8a/libxray.so → app/src/main/jniLibs/arm64-v8a/

# 3) open in Android Studio or:
cd app/android && ./gradlew :app:assembleDebug
```

Injected preload: `window.uxpDesktop = { platform:'android', apiBase:'http://127.0.0.1:2499' }`.
