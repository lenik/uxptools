"""SSH helpers — prefer system ssh + ~/.ssh/config."""
from __future__ import annotations

import os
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
