#!/bin/bash
set -euo pipefail
ROOT="${1:?instance dir}"
if python3 -c 'import uxp.lifecycle.bare' 2>/dev/null; then
  exec python3 -m uxp.lifecycle.bare down "$ROOT"
fi
exit 1
