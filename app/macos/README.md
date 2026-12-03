# app/macos — native uxp host (phase 3)

WKWebView + libxray as an alternative to Electron `uxp-web`. Reuse
[`port/macos`](../../port/macos) / [`port/xray-core`](../../port/xray-core) and the
same API contract as iOS ([docs/api-native-v1.md](../../docs/api-native-v1.md)).

Scaffold intentionally thin until Android/iOS land; Electron remains supported.
