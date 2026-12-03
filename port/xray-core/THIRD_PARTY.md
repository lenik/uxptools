# Third-party: Xray-core

`libxray` embeds [XTLS/Xray-core](https://github.com/XTLS/Xray-core).

| Component | License | Notes |
|-----------|---------|-------|
| Xray-core | **MPL-2.0** | Keep notices; source via `make -C port/xray-core fetch` → `work/Xray-core` |
| uxptools libxray wrapper + apps | Project license (`debian/copyright`) | AGPL-oriented packaging rules apply to uxptools code |

When shipping APK/IPA/app bundles that include `libxray.so` / `libxray.a`, include
this file and Xray-core’s `LICENSE` from the pinned tag.
