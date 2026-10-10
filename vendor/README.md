# vendor/

Binary payloads (not committed — see root `.gitignore`):

| File | Source |
|------|--------|
| `xray` | `make vendor` → Xray-core release |
| `ss-v2ray-plugin` | copied from distro `/usr/bin` or package `shadowsocks-v2ray-plugin` |

```bash
make vendor
sudo make install-bins    # → /usr/bin
# or: SUDO_PASS='…' make install-bins   # uses SUDO_ASKPASS
```
