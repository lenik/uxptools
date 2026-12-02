"""SSH helpers — prefer system ssh + ~/.ssh/config."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path


@dataclass
class SSHTarget:
    host: str
    port: int | None = None
    user: str | None = None
    password: str | None = None
    sudo_password: str | None = None

    def dest(self) -> str:
        if self.user:
            return f"{self.user}@{self.host}"
        return self.host

    def ssh_base(self, *, batch: bool | None = None) -> list[str]:
        use_batch = batch if batch is not None else not bool(self.password)
        cmd = ["ssh", "-o", f"BatchMode={'yes' if use_batch else 'no'}"]
        cmd += ["-o", "StrictHostKeyChecking=accept-new"]
        if self.port:
            cmd += ["-p", str(self.port)]
        cmd.append(self.dest())
        return cmd


def run_ssh(target: SSHTarget, remote_cmd: str, *, check: bool = False) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    base = target.ssh_base()
    if target.password:
        askpass = _write_askpass(target.password)
        env["SSH_ASKPASS"] = askpass
        env["SSH_ASKPASS_REQUIRE"] = "force"
        env.setdefault("DISPLAY", ":0")
    cmd = base + [remote_cmd]
    return subprocess.run(cmd, capture_output=True, text=True, check=check, env=env)


def rsync_to(target: SSHTarget, local: Path, remote_path: str, *, delete: bool = False) -> int:
    ssh_parts = ["ssh", "-o", "StrictHostKeyChecking=accept-new"]
    if target.port:
        ssh_parts += ["-p", str(target.port)]
    cmd = [
        "rsync",
        "-az",
        "-e",
        " ".join(ssh_parts),
        "--exclude",
        "log/",
        "--exclude",
        ".run/",
    ]
    if delete:
        cmd.append("--delete")
    cmd += [str(local).rstrip("/") + "/", f"{target.dest()}:{remote_path.rstrip('/')}/"]
    return subprocess.call(cmd)


def _scp_base(target: SSHTarget) -> list[str]:
    cmd = ["scp", "-o", "StrictHostKeyChecking=accept-new"]
    if target.port:
        cmd += ["-P", str(target.port)]
    return cmd


def scp_to(target: SSHTarget, local: Path | str, remote_path: str, *, recursive: bool = False) -> int:
    """Copy a file or directory to the remote host via scp (Windows OpenSSH friendly)."""
    env = os.environ.copy()
    if target.password:
        askpass = _write_askpass(target.password)
        env["SSH_ASKPASS"] = askpass
        env["SSH_ASKPASS_REQUIRE"] = "force"
        env.setdefault("DISPLAY", ":0")
    cmd = _scp_base(target)
    if recursive:
        cmd.append("-r")
    cmd += [str(local), f"{target.dest()}:{remote_path}"]
    return subprocess.call(cmd, env=env)


def _remote_mkdir(target: SSHTarget, remote_path: str) -> None:
    remote_path = remote_path.replace("\\", "/").rstrip("/")
    run_ssh(
        target,
        "powershell -NoProfile -Command "
        + '"'
        + f"New-Item -ItemType Directory -Force -Path '{remote_path}' | Out-Null"
        + '"',
    )


def scp_tree(
    target: SSHTarget,
    local: Path,
    remote_path: str,
    *,
    excludes: tuple[str, ...] = ("log", ".run", "__pycache__"),
    replace_dirs: bool = True,
) -> int:
    """Upload a directory tree with simple excludes, for hosts without rsync.

    Files are scp'd one-by-one into place. Windows OpenSSH `scp -r src dest`
    nests as dest/src when dest already exists, and remote dirs are often locked
    by running services — so we never rely on recursive dir replace.
    """
    del replace_dirs  # kept for call-site compat; always file-wise now
    local = Path(local)
    if not local.is_dir():
        raise FileNotFoundError(local)

    remote_path = remote_path.replace("\\", "/").rstrip("/")
    _remote_mkdir(target, remote_path)

    with tempfile.TemporaryDirectory(prefix="uxp-scp-") as td:
        staging = Path(td) / "tree"
        staging.mkdir()
        for root, dirs, files in os.walk(local):
            rel = Path(root).relative_to(local)
            dirs[:] = [d for d in dirs if d not in excludes and d != "__pycache__"]
            dest_dir = staging / rel
            dest_dir.mkdir(parents=True, exist_ok=True)
            for fn in files:
                if fn.endswith(".pyc"):
                    continue
                shutil.copy2(Path(root) / fn, dest_dir / fn)

        rc = 0
        for root, dirs, files in os.walk(staging):
            rel = Path(root).relative_to(staging)
            remote_dir = remote_path if str(rel) == "." else f"{remote_path}/{rel.as_posix()}"
            _remote_mkdir(target, remote_dir)
            for fn in files:
                r = scp_to(target, Path(root) / fn, f"{remote_dir}/{fn}", recursive=False)
                if r != 0:
                    rc = r
        return rc


def _write_askpass(password: str) -> str:
    fd, path = tempfile.mkstemp(prefix="uxp-askpass-", text=True)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        # printf %s avoids most shell metacharacter issues
        f.write("printf '%s\\n' ")
        f.write(shlex_quote(password))
        f.write("\n")
    os.chmod(path, 0o700)
    return path


def shlex_quote(s: str) -> str:
    import shlex

    return shlex.quote(s)
