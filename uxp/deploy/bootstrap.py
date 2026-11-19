"""Bootstrap a remote host for bare uxpserv (packages + vendor bins)."""
from __future__ import annotations

import shlex
import subprocess
from pathlib import Path

from uxp.deploy.ssh import SSHTarget, run_ssh, rsync_to
from uxp.util.paths import find_repo_root


def bootstrap_bare_serv(
    target: SSHTarget,
    *,
    remote_root: str = "/home/instance",
    nftconf_deb: Path | str | None = None,
) -> None:
    """Install make/ss-server deps, push xray + v2ray-plugin, optional nftconf.deb."""
    repo = find_repo_root()
    xray = repo / "vendor" / "xray"
    plugin = repo / "vendor" / "ss-v2ray-plugin"
    if not xray.is_file() or not plugin.is_file():
        raise FileNotFoundError(f"missing vendor bins under {repo}/vendor")

    # instance root (prefer non-sudo when the tree is already writable)
    cp = run_ssh(
        target,
        f"mkdir -p {shlex.quote(remote_root)} 2>/dev/null || "
        f"sudo mkdir -p {shlex.quote(remote_root)}; "
        f"test -w {shlex.quote(remote_root)} || "
        f"sudo chown $(id -un):$(id -gn) {shlex.quote(remote_root)}",
    )
    if cp.returncode != 0:
        raise RuntimeError(f"mkdir instance failed: {cp.stderr or cp.stdout}")

    # apt packages (Debian) — skip when already present; tolerate broken 3rd-party repos
    apt_script = r"""
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export PATH="/usr/local/bin:/usr/sbin:/usr/bin:/bin"
# nft lives in /usr/sbin — symlink when we can
if [[ -x /usr/sbin/nft ]]; then
  mkdir -p "$HOME/bin"
  ln -sfn /usr/sbin/nft "$HOME/bin/nft" 2>/dev/null || true
  sudo -n ln -sfn /usr/sbin/nft /usr/local/bin/nft 2>/dev/null || true
fi
export PATH="$HOME/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin"
have_all=1
command -v ss-server >/dev/null || have_all=0
command -v make >/dev/null || have_all=0
{ command -v nft >/dev/null || [[ -x /usr/sbin/nft ]]; } || have_all=0
command -v rsync >/dev/null || have_all=0
command -v jq >/dev/null || have_all=0
if [[ "$have_all" -eq 1 ]]; then
  echo 'apt deps already present — skip apt-get'
  command -v ss-server; command -v make; command -v nft || echo /usr/sbin/nft
  exit 0
fi
if [[ -f /etc/apt/sources.list.d/debian.sources ]]; then
  sudo sed -i \
    -e 's|http://deb.debian.org|https://mirrors.tuna.tsinghua.edu.cn|g' \
    -e 's|https://deb.debian.org|https://mirrors.tuna.tsinghua.edu.cn|g' \
    -e 's|http://security.debian.org/debian-security|https://mirrors.tuna.tsinghua.edu.cn/debian-security|g' \
    -e 's|https://security.debian.org/debian-security|https://mirrors.tuna.tsinghua.edu.cn/debian-security|g' \
    /etc/apt/sources.list.d/debian.sources 2>/dev/null || true
fi
# Prefer CN mirror lists when present; do not fail hard on stale 3rd-party keys
sudo apt-get update -o Acquire::AllowReleaseInfoChange=true 2>/tmp/uxp-apt-update.err || true
if ! sudo apt-get install -y --no-install-recommends \
  make rsync ca-certificates curl jq \
  shadowsocks-libev nftables; then
  echo 'warn: apt-get install failed; checking whether deps already usable'
  cat /tmp/uxp-apt-update.err 2>/dev/null || true
fi
sudo ln -sfn /usr/sbin/nft /usr/local/bin/nft 2>/dev/null || true
missing=
command -v ss-server >/dev/null || missing="$missing ss-server"
command -v make >/dev/null || missing="$missing make"
{ command -v nft >/dev/null || [[ -x /usr/sbin/nft ]]; } || missing="$missing nft"
if [[ -n "$missing" ]]; then
  echo "missing required tools:$missing"
  exit 1
fi
command -v ss-server
command -v make
command -v nft || echo /usr/sbin/nft
"""
    cp = run_ssh(target, apt_script)
    if cp.returncode != 0:
        raise RuntimeError(f"apt bootstrap failed:\n{cp.stdout}\n{cp.stderr}")
    if cp.stdout:
        print(cp.stdout)

    # push bins — install to /usr/local/bin when sudo works, else ~/bin
    remote_tmp = "/tmp/uxp-vendor"
    run_ssh(target, f"mkdir -p {remote_tmp}")
    _scp(target, xray, f"{remote_tmp}/xray")
    _scp(target, plugin, f"{remote_tmp}/ss-v2ray-plugin")
    cp = run_ssh(
        target,
        f"set -e; "
        f"if sudo -n true 2>/dev/null; then "
        f"  sudo install -m 0755 {remote_tmp}/xray /usr/local/bin/xray && "
        f"  sudo install -m 0755 {remote_tmp}/ss-v2ray-plugin /usr/local/bin/ss-v2ray-plugin && "
        f"  sudo ln -sfn ss-v2ray-plugin /usr/local/bin/v2ray-plugin; "
        f"else "
        f"  mkdir -p \"$HOME/bin\" && "
        f"  install -m 0755 {remote_tmp}/xray \"$HOME/bin/xray\" && "
        f"  install -m 0755 {remote_tmp}/ss-v2ray-plugin \"$HOME/bin/ss-v2ray-plugin\" && "
        f"  ln -sfn ss-v2ray-plugin \"$HOME/bin/v2ray-plugin\" && "
        f"  echo 'warn: no passwordless sudo — bins installed under $HOME/bin'; "
        f"fi; "
        f"export PATH=\"$HOME/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin\"; "
        f"xray version | head -1; ss-v2ray-plugin -version 2>&1 | head -1 || true",
    )
    if cp.returncode != 0:
        raise RuntimeError(f"bin install failed: {cp.stderr or cp.stdout}")
    if cp.stdout:
        print(cp.stdout)

    # nftconf deb optional (skip quietly without sudo)
    deb = Path(nftconf_deb) if nftconf_deb else _find_nftconf_deb()
    if deb and deb.is_file():
        _scp(target, deb, f"{remote_tmp}/nftconf.deb")
        cp = run_ssh(
            target,
            f"if sudo -n true 2>/dev/null; then "
            f"  sudo apt-get install -y {remote_tmp}/nftconf.deb || sudo dpkg -i {remote_tmp}/nftconf.deb; "
            f"  command -v nftconf; "
            f"else echo 'warn: skip nftconf.deb (no passwordless sudo)'; fi",
        )
        if cp.returncode != 0:
            print(f"warn: nftconf install failed: {cp.stderr or cp.stdout}")
        elif cp.stdout:
            print(cp.stdout)

    # Known host conflicts (same checks as docs/bare-vs-docker.md)
    conflict = run_ssh(
        target,
        r"""
set -e
echo '=== env checks ==='
# Debian default LSB shadowsocks conflicts with our ports / PATH noise
if systemctl is-active shadowsocks-libev >/dev/null 2>&1 || systemctl is-enabled shadowsocks-libev >/dev/null 2>&1; then
  echo 'conflict: disabling shadowsocks-libev.service'
  sudo systemctl disable --now shadowsocks-libev 2>/dev/null || true
fi
# Port preflight
BUSY=$(ss -lnt 2>/dev/null | grep -E ':(10527|11054|11581|12108|12635|13162|13689|14216|14743|15270)\b' || true)
if [[ -n "$BUSY" ]]; then
  echo "warn: ports already listening (resolve before deploy):"
  echo "$BUSY"
fi
# Memory hint for docker vs bare
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
echo "MemTotal=${MEM_MB}MiB"
if [[ "$MEM_MB" -lt 1500 ]]; then
  echo 'hint: <1.5GiB RAM — prefer MODE=bare (Docker image ~1GiB)'
fi
# Reality dest hint: nothing on :443 locally is OK if dest is external
if ! ss -lnt 2>/dev/null | grep -q ':443\b'; then
  echo 'hint: no local :443 — reality dest should be host:443 (e.g. acquisync.com:443), not 127.0.0.1:443'
fi
""",
    )
    print(conflict.stdout or "")

    # linger for user systemd
    cp = run_ssh(
        target,
        "loginctl enable-linger $(id -un) 2>/dev/null || "
        "sudo -n loginctl enable-linger $(id -un) 2>/dev/null || "
        "echo 'warn: enable-linger needs sudo on this host'",
    )
    print(cp.stdout or "")

    # GCP VPC firewall (best-effort) — host nft alone is not enough on GCE.
    # Always create-or-update so legacy rules (10527/20527/…/50527) get refreshed
    # when the tier port layout changes.
    from uxp.tiers import all_remote_ports

    fw_ports = ",".join(f"tcp:{p}" for p in all_remote_ports(include_wss_front=True))
    gcp = run_ssh(
        target,
        f"""
if curl -s -H "Metadata-Flavor: Google" --connect-timeout 2 \\
    http://metadata.google.internal/computeMetadata/v1/project/project-id >/dev/null; then
  PROJECT=$(curl -s -H "Metadata-Flavor: Google" http://metadata.google.internal/computeMetadata/v1/project/project-id)
  if command -v gcloud >/dev/null; then
    gcloud config set project "$PROJECT" >/dev/null
    RULES="{fw_ports}"
    if gcloud compute firewall-rules describe uxp-proxy-ports --project="$PROJECT" >/dev/null 2>&1; then
      gcloud compute firewall-rules update uxp-proxy-ports \\
        --project="$PROJECT" --allow="$RULES" || true
    else
      gcloud compute firewall-rules create uxp-proxy-ports \\
        --project="$PROJECT" --direction=INGRESS --priority=1000 --network=default \\
        --action=ALLOW \\
        --rules="$RULES" \\
        --source-ranges=0.0.0.0/0 \\
        --description="uxptools uxpserv proxy ports" || true
    fi
  fi
fi
""",
    )
    if gcp.stdout:
        print(gcp.stdout)
    print("bootstrap bare serv OK")


def _find_nftconf_deb() -> Path | None:
    for p in (
        Path("/home/istore/deb/nftconf_1.3.2_amd64.deb"),
        Path("/home/istore/deb/nftconf_1.3.1_amd64.deb"),
    ):
        if p.is_file():
            return p
    return None


def _scp(target: SSHTarget, local: Path, remote: str) -> None:
    cmd = ["scp", "-o", "StrictHostKeyChecking=accept-new"]
    if target.port:
        cmd += ["-P", str(target.port)]
    cmd += [str(local), f"{target.dest()}:{remote}"]
    rc = subprocess.call(cmd)
    if rc != 0:
        raise RuntimeError(f"scp failed: {local} -> {remote}")
