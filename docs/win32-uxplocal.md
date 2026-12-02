# Windows uxplocal (`MODE=win32`)

**Bare PE + PowerShell supervisor — not Docker.**  
`C:\Program Files\uxptools` is created by **`setup.msi`** (or `setup.exe`) on the Windows host — not by hand-copying.  
`uxpinstall deploy local` is a *dev/upgrade* SCP of the same tree.

## Install (canonical)

On Windows, beside each other:

```text
setup.msi          # or setup.exe (Inno)
packages/          # flat: sslocal.exe, xray.exe, make.exe, proxy-router/, …
uxp-web.exe        # optional Electron console
```

Run **`setup.msi`** (admin). It writes:

```text
C:\Program Files\uxptools\
  runtime\win32\bin\     # sslocal, xray, v2ray-plugin, …
  runtime\win32\lib\proxy-router\
  runtime\win32\lib\split-{proxy,dns,data}\
  win32\                 # shared supervisor / install-service (NOT per-instance)
  uxp\                   # (also refreshed by deploy)
  config\client.json     # default node + proxy/DNS modes (created on Apply)
  uxp-web.exe
  .env
  install-scripts\
C:\Windows\System32\make.exe
```

Instances stay data-only:

```text
C:\home\instance\uxplocal.1\    # Makefile, .env, conf\, log\
  # no win32\ — make up uses %ProgramFiles%\uxptools\win32\supervisor.ps1
```

```bat
make -C C:\home\instance\uxplocal.1 up
make -C C:\home\instance\uxplocal.1 install
make -C C:\home\instance\uxplocal.1 remove
```

`make install` registers **Windows Services** (one per tier + router) under
`uxptools-uxplocal-N-t01` … `t10` and `…-router` — open **`services.msc`**.
One UAC elevation installs the whole batch. Legacy Scheduled Task names are removed on install.
uxp-web **Install service** / **Remove service** streams progress and may prompt UAC.

Tier pads (Monitor / LocalDetail): right-click → **Open** / **Set as default** /
**System Proxy** (WinINET toggle).

**Settings** (uxp-web `/settings`): proxy mode None / Global / Smart / Foreigns and
DNS mode None / Global / Smart. Modes other than None start local 分流 helpers
(`split-proxy` / `split-dns` under `runtime\win32\lib\`) using the default node as
SOCKS upstream, then apply WinINET (HTTP CONNECT front on the 分流 listen port) and
best-effort system DNS. State lives in `%ProgramFiles%\uxptools\config\client.json`.

SS tiers 1–4 use `chacha20-ietf-poly1305` (supported by shadowsocks-libev **and**
shadowsocks-rust `sslocal`). Deprecated `xchacha20-ietf-poly1305` was removed from rust.

## Build installer (Linux/Windows)

```bash
make runtime-win32
make -C template/uxplocal/win32 packages
make -C template/uxplocal/win32 setup-msi   # needs wixl / WiX → setup.msi
make -C template/uxplocal/win32 setup       # needs ISCC → setup.exe
```

## Deploy (dev / refresh without MSI)

```bash
./bin/uxpinstall deploy local --host lenik-p73 --mode win32
# pushes runtime + shared win32 helpers + System32\make + uxp + instances
./bin/uxpinstall deploy web --host lenik-p73
# → C:\Program Files\uxptools\uxp-web.exe
```

## Electron console

`uxp-web.exe` lives under **Program Files\uxptools** (after setup or `deploy web`).  
`.env` next to it sets `UXP_INSTANCE_ROOT` / `UXP_REPO` (system Python; no bundled Python).

## vs Docker / bare

| Mode | Host | Supervisor |
|------|------|------------|
| `docker` | Linux | compose |
| `bare` | Linux | user systemd |
| `win32` | Windows | `Program Files\uxptools\win32\supervisor.ps1` (WMI Create) |

`make up` must not pass `-WindowStyle Hidden` to PowerShell (that hides the make console);
children are detached via `Win32_Process.Create` so they survive supervisor/SSH exit.
