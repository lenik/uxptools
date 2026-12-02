"""OS system-proxy helpers (Windows WinINET; Linux no-op / env hint).

Windows Settings' "Address" box splits ProxyServer on the last ':' and often
prefixes http:// — so `socks=127.0.0.1:PORT` shows up as `http://socks=127.0.0.1`.
We therefore write plain `127.0.0.1:PORT` (HTTP/HTTPS proxy form). That matches
the Settings UI and works with the proxy-router HTTP CONNECT front; for a raw
SOCKS-only tier port, pass kind=\"socks\" to keep the WinINET `socks=` form.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from typing import Any


def get_system_proxy() -> dict[str, Any]:
    if sys.platform == "win32":
        return _win_get()
    return {"enabled": False, "server": None, "platform": sys.platform, "supported": False}


def set_system_proxy(
    *,
    enable: bool,
    socks_host: str = "127.0.0.1",
    socks_port: int | None = None,
    kind: str = "http",
) -> dict[str, Any]:
    """Enable/disable Windows system proxy.

    kind:
      - \"http\" (default): ProxyServer = host:port  (Settings-friendly; needs HTTP CONNECT)
      - \"socks\": ProxyServer = socks=host:port  (WinINET SOCKS; Settings UI looks odd)
    """
    if sys.platform == "win32":
        return _win_set(
            enable=enable,
            socks_host=socks_host,
            socks_port=socks_port,
            kind=kind,
        )
    return {
        "ok": False,
        "error": "system proxy toggle is only implemented on Windows",
        "supported": False,
    }


def _win_get() -> dict[str, Any]:
    ps = r"""
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$en = [int](Get-ItemProperty -Path $reg -Name ProxyEnable -ErrorAction SilentlyContinue).ProxyEnable
$srv = [string](Get-ItemProperty -Path $reg -Name ProxyServer -ErrorAction SilentlyContinue).ProxyServer
$obj = [ordered]@{ enabled = ($en -eq 1); server = $srv; platform = 'win32'; supported = $true }
$obj | ConvertTo-Json -Compress
"""
    try:
        cp = subprocess.run(
            ["powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
            capture_output=True,
            text=True,
            check=False,
            timeout=15,
        )
        data = json.loads((cp.stdout or "").strip() or "{}")
        data.setdefault("supported", True)
        data.setdefault("platform", "win32")
        return data
    except Exception as e:
        return {"enabled": False, "server": None, "platform": "win32", "supported": True, "error": str(e)}


def _win_set(*, enable: bool, socks_host: str, socks_port: int | None, kind: str) -> dict[str, Any]:
    if enable and not socks_port:
        return {"ok": False, "error": "socks_port required to enable"}
    if enable:
        host = socks_host or "127.0.0.1"
        port = int(socks_port)
        if (kind or "http").lower() == "socks":
            # WinINET SOCKS — Settings Address becomes "socks=127.0.0.1" (looks wrong).
            server = f"socks={host}:{port}"
        else:
            # Plain host:port — Settings shows Address=127.0.0.1 Port=N correctly.
            server = f"{host}:{port}"
    else:
        server = ""
    en = 1 if enable else 0
    # Escape for single-quoted PowerShell string
    server_ps = server.replace("'", "''")
    ps = rf"""
$ErrorActionPreference = 'Stop'
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
Set-ItemProperty -Path $reg -Name ProxyEnable -Value {en} -Type DWord
if ({en} -eq 1) {{
  Set-ItemProperty -Path $reg -Name ProxyServer -Value '{server_ps}'
  # Clear WPAD/PAC so manual proxy wins
  Remove-ItemProperty -Path $reg -Name AutoConfigURL -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $reg -Name ProxyOverride -Value '<local>;localhost;127.0.0.1;*.local' -ErrorAction SilentlyContinue
}} else {{
  Remove-ItemProperty -Path $reg -Name ProxyServer -ErrorAction SilentlyContinue
}}
Add-Type -Namespace Uxp -Name WinINet -MemberDefinition @"
[System.Runtime.InteropServices.DllImport("wininet.dll", SetLastError=true)]
public static extern bool InternetSetOption(System.IntPtr h, int o, System.IntPtr b, int l);
"@ -ErrorAction SilentlyContinue
[void][Uxp.WinINet]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0)
[void][Uxp.WinINet]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0)
$obj = [ordered]@{{ ok = $true; enabled = ({en} -eq 1); server = '{server_ps}'; platform = 'win32'; supported = $true }}
$obj | ConvertTo-Json -Compress
"""
    try:
        cp = subprocess.run(
            ["powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
            capture_output=True,
            text=True,
            check=False,
            timeout=20,
        )
        raw = (cp.stdout or "").strip()
        if not raw:
            return {"ok": False, "error": cp.stderr or f"exit {cp.returncode}", "supported": True}
        data = json.loads(raw)
        data["ok"] = bool(data.get("ok", cp.returncode == 0))
        return data
    except Exception as e:
        return {"ok": False, "error": str(e), "supported": True}
