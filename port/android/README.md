# port/android

Native Android **runtime** for [`app/android`](../../app/android) — not Termux.

```text
runtime/android/
  include/xray.h
  lib/
    arm64-v8a/libxray.so     # needs ANDROID_NDK_HOME
    armeabi-v7a/libxray.so
    geo/{geoip,geosite}.dat
    split-data/…
    jni/xray_jni.cpp
  assets/                    # copy into APK assets/
    geo/  split-data/
```

```bash
export ANDROID_NDK_HOME=/path/to/ndk
make -C port/android install
make -C port/android xray geo split-data jni   # single components
make -C app/android jni assets
```

Components: `xray` · `geo` · `split-data` · `jni` (see Makefiles under each dir).
