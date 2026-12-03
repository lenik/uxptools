# port/ios

Native iPhone/iPad **runtime** for [`app/ios`](../../app/ios).

```text
runtime/ios/
  include/xray.h
  include/module.modulemap
  lib/
    libxray.a              # needs Xcode (macOS)
    geo/{geoip,geosite}.dat
    split-data/…
    bridge/XrayBridge.swift
  assets/geo/  assets/split-data/
```

```bash
# on macOS:
make -C port/ios install
make -C port/ios xray geo split-data bridge
```

Components: `xray` · `geo` · `split-data` · `bridge`.
