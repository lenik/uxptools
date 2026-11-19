"""Choose TUI vs GUI."""
from __future__ import annotations

import os
import sys


def choose_ui(forced: str | None = None) -> str:
    """Return 'tui' or 'gui'. forced is 'tui'|'gui'|None."""
    if forced in ("tui", "gui"):
        return forced
    # pipes / non-tty → tui text-friendly; no DISPLAY → tui
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        return "tui"
    if not os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY"):
        return "tui"
    return "gui"
