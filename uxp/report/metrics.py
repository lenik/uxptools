"""Per-port process / connection / traffic snapshots for local+serv reports."""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any


def enrich_ports(ports: list[int]) -> dict[int, dict[str, Any]]:
    """Return {port: {pid, process, connections, rx_bytes, tx_bytes}}."""
    out: dict[int, dict[str, Any]] = {
        p: {
            "pid": None,
            "process": None,
            "connections": 0,
            "rx_bytes": None,
            "tx_bytes": None,
        }
        for p in ports
    }
    if not ports:
        return out

    # Listeners → pid/process (may be empty without privileges / other netns)
    try:
        cp = subprocess.run(
            ["ss", "-lntp"],
            capture_output=True,
            text=True,
            check=False,
            timeout=3,
        )
        for line in (cp.stdout or "").splitlines():
            port = _parse_local_port(line)
            if port is None or port not in out:
                continue
            m = re.search(r'users:\(\("([^"]+)",pid=(\d+)', line)
            if m:
                out[port]["process"] = m.group(1)
                out[port]["pid"] = int(m.group(2))
    except Exception:
        pass

    # Docker host-network / unprivileged host: resolve via /proc cmdline + conf
    missing = [p for p, info in out.items() if not info.get("pid")]
    if missing:
        _enrich_from_proc(out, missing)

    # Established peers per local port
    try:
        cp = subprocess.run(
            ["ss", "-ntp", "state", "established"],
            capture_output=True,
            text=True,
            check=False,
            timeout=3,
        )
        for line in (cp.stdout or "").splitlines():
            port = _parse_local_port(line)
            if port is not None and port in out:
                out[port]["connections"] += 1
    except Exception:
        pass

    # /proc/<pid>/io cumulative bytes (process-wide, still useful signal)
    for _port, info in out.items():
        pid = info.get("pid")
        if not pid:
            continue
        io = _read_proc_io(int(pid))
        if io:
            info["rx_bytes"] = io.get("read_bytes")
            info["tx_bytes"] = io.get("write_bytes")
    return out


def format_bytes(n: int | None) -> str | None:
    if n is None:
        return None
    units = ["B", "KiB", "MiB", "GiB", "TiB"]
    v = float(n)
    for u in units:
        if v < 1024 or u == units[-1]:
            if u == "B":
                return f"{int(v)} {u}"
            return f"{v:.1f} {u}"
        v /= 1024.0
    return str(n)


def _enrich_from_proc(out: dict[int, dict[str, Any]], missing: list[int]) -> None:
    want = set(missing)
    proc = Path("/proc")
    try:
        entries = list(proc.iterdir())
    except OSError:
        return
    for ent in entries:
        if not ent.name.isdigit():
            continue
        pid = int(ent.name)
        try:
            raw = (ent / "cmdline").read_bytes()
        except OSError:
            continue
        if not raw:
            continue
        parts = [p.decode("utf-8", "replace") for p in raw.split(b"\0") if p]
        if not parts:
            continue
        conf = _config_from_cmdline(parts)
        if not conf:
            continue
        port = _safe_port_from_config(Path(conf))
        if port is None:
            # Docker: conf may only be visible under the container rootfs
            port = _safe_port_from_config(Path(f"/proc/{pid}/root") / conf.lstrip("/"))
        if port is None:
            port = _port_from_conf_name(conf, want)
        if port is None or port not in want:
            continue
        info = out[port]
        if info.get("pid"):
            continue
        info["pid"] = pid
        base = Path(parts[0]).name
        info["process"] = base or parts[0]
        want.discard(port)
        if not want:
            return


def _safe_port_from_config(path: Path) -> int | None:
    try:
        return _port_from_config(path)
    except OSError:
        return None


def _port_from_conf_name(conf: str, want: set[int]) -> int | None:
    """Map sslN / xray-tN / reality-client filenames onto SOCKS ports (…1–…0)."""
    name = Path(conf).name
    tier: int | None = None
    m = re.match(r"ssl(\d+)\.json$", name)
    if m:
        tier = int(m.group(1))
    else:
        m = re.match(r"xray-t(\d+)\.json$", name)
        if m:
            tier = int(m.group(1))
        elif name.startswith("reality-client"):
            tier = 5
        else:
            sm = re.match(r"ss-(\d+)\.json$", name)
            if sm:
                try:
                    return int(sm.group(1))
                except ValueError:
                    return None
    if tier is None:
        return None
    for port in want:
        # local SOCKS formula PORT_BASE*10+tier → last digit is tier (10 → 0)
        if (10 if port % 10 == 0 else port % 10) == tier:
            return port
    return None


def _config_from_cmdline(parts: list[str]) -> str | None:
    joined = " ".join(parts)
    if "ss-local" in parts[0] or parts[0].endswith("ss-local") or "ss-server" in parts[0]:
        for i, p in enumerate(parts):
            if p in ("-c", "--config") and i + 1 < len(parts):
                return parts[i + 1]
    if "xray" in parts[0] or parts[0].endswith("/xray"):
        for i, p in enumerate(parts):
            if p in ("-config", "run") and i + 1 < len(parts):
                # `xray run -config file` or `xray -config file`
                if p == "run":
                    continue
                return parts[i + 1]
            if p == "-config" and i + 1 < len(parts):
                return parts[i + 1]
        # xray run -config PATH
        m = re.search(r"-config\s+(\S+)", joined)
        if m:
            return m.group(1)
    return None


def _port_from_config(path: Path) -> int | None:
    if not path.is_file():
        # Host may see container path via /proc/<pid>/root
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, UnicodeError):
        return None
    if isinstance(data, dict):
        if "local_port" in data:
            try:
                return int(data["local_port"])
            except (TypeError, ValueError):
                pass
        if "server_port" in data and "local_port" not in data and "inbounds" not in data:
            # ss-server listen port
            try:
                return int(data["server_port"])
            except (TypeError, ValueError):
                pass
        for inbound in data.get("inbounds") or []:
            if isinstance(inbound, dict) and "port" in inbound:
                try:
                    return int(inbound["port"])
                except (TypeError, ValueError):
                    continue
    return None


def _parse_local_port(line: str) -> int | None:
    # e.g. LISTEN ... 0.0.0.0:50181 or *:12635 or [::]:10527
    m = re.search(r"(?:[\d\.:\[\]]+|[*]):(\d+)\s", line)
    if not m:
        m = re.search(r":(\d+)\s+\S+\s+users:", line)
    if not m:
        return None
    try:
        return int(m.group(1))
    except ValueError:
        return None


def _read_proc_io(pid: int) -> dict[str, int] | None:
    path = Path(f"/proc/{pid}/io")
    if not path.is_file():
        return None
    try:
        data: dict[str, int] = {}
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            if ":" not in line:
                continue
            k, v = line.split(":", 1)
            data[k.strip()] = int(v.strip())
        return data
    except (OSError, ValueError):
        return None
