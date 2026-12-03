# app/ios — native uxp (WKWebView + Packet Tunnel + libxray)

iPhone / iPad host for the same SPA + API contract as Android
([docs/api-native-v1.md](../../docs/api-native-v1.md)).

```text
app/ios/
  UxpApp/                 # main app (WKWebView)
  UxpTunnel/              # Network Extension (Packet Tunnel)
  Shared/                 # API + Xray bridge
```

Build on **macOS + Xcode** with Network Extension entitlement (sideload /
enterprise). Link `runtime/ios/lib/libxray.a` from `make -C port/ios install`.

```bash
cd web && pnpm build
# copy web/dist into UxpApp/Resources/www
make -C port/ios install
# open UxpApp.xcodeproj (create in Xcode from these sources) or use SwiftPM helpers
```
