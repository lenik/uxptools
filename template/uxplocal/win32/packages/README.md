# packages/ — external setup payload (flat)

Sit **next to** `setup.msi` / `setup.exe`. Not packed into the installer.

| Entry | Installed to |
|-------|----------------|
| `sslocal.exe`, `xray.exe`, … | `{autopf}\uxptools\runtime\win32\bin` |
| `make.exe` | `C:\Windows\System32\make.exe` |
| `proxy-router/` | `{autopf}\uxptools\runtime\win32\lib\proxy-router` |
| `split-proxy/`, `split-dns/`, `split-data/` | `{autopf}\uxptools\runtime\win32\lib\…` (Settings 分流) |
| `install-payload.ps1` | runs at install time |

Shared scripts (`supervisor.ps1`, …) ship **inside** the MSI/EXE → `{autopf}\uxptools\win32\`.

```bash
make -C template/uxplocal/win32 packages setup-msi
```
