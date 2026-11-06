#!/usr/bin/env python3
"""Insert proxy-extra.conf into acquisync front.conf before each 'location /'.

Must run AFTER nginx.1 render-vhosts.sh (render rebuilds front.conf and would
otherwise wipe /api/sync/stream). nginx.1 scripts/up.sh should call this last.
"""
from pathlib import Path
import sys

front = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/instance/nginx.1/vhost/acquisync/front.conf")
extra = Path(sys.argv[2] if len(sys.argv) > 2 else "/home/instance/nginx.1/vhost/acquisync/proxy-extra.conf")
extra_txt = extra.read_text().rstrip() + "\n\n"
text = front.read_text()
if "/api/sync/stream" in text:
    print("front.conf already patched")
    raise SystemExit(0)
out = []
for line in text.splitlines(keepends=True):
    if line.lstrip().startswith("location / {"):
        out.append(extra_txt)
    out.append(line)
front.write_text("".join(out))
print(f"patched {front}")
