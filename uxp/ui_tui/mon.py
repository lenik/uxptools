"""Simple TUI for uxpmon (text refresh; textual if available)."""
from __future__ import annotations

import json
import sys
import time
from typing import TYPE_CHECKING

from uxp.core.instance import Role, list_instances
from uxp.monitor.local import collect_local_status, summarize_all

if TYPE_CHECKING:
    from uxp.core.instance import Instance


def run_mon_tui(inst: Instance | None, *, root: str) -> int:
    try:
        return _textual_mon(inst, root=root)
    except Exception:
        return _plain_mon(inst, root=root)


def _plain_mon(inst: Instance | None, *, root: str) -> int:
    print("uxpmon TUI (plain). Ctrl+C to exit.\n")
    try:
        while True:
            if inst:
                st = collect_local_status(inst)
                _print_one(st)
            else:
                for st in summarize_all(root):
                    _print_one(st)
                    print("-" * 40)
            time.sleep(2)
            print("\033[2J\033[H", end="")  # clear
    except KeyboardInterrupt:
        print()
        return 0


def _print_one(st: dict) -> None:
    print(f"{st['name']}  mode={st['mode']}  remote={st.get('remote')}  router={st.get('router_port')}")
    for ch in st.get("channels", []):
        mark = "UP" if ch.get("listening") else "DOWN"
        print(f"  tier{ch['tier']} :{ch['port']}  [{mark}]")
    router = st.get("router") or {}
    if router:
        mark = "UP" if router.get("listening") else "DOWN"
        print(f"  router :{router.get('port')} [{mark}] sel={router.get('selection')}")


def _textual_mon(inst: Instance | None, *, root: str) -> int:
    from textual.app import App, ComposeResult
    from textual.widgets import Footer, Header, Static

    class MonApp(App):
        BINDINGS = [("q", "quit", "Quit"), ("r", "refresh", "Refresh")]

        def compose(self) -> ComposeResult:
            yield Header()
            yield Static(id="body")
            yield Footer()

        def on_mount(self) -> None:
            self.set_interval(2.0, self.action_refresh)
            self.action_refresh()

        def action_refresh(self) -> None:
            if inst:
                data = [collect_local_status(inst)]
            else:
                data = summarize_all(root)
            lines = []
            for st in data:
                lines.append(f"{st['name']} mode={st['mode']} remote={st.get('remote')}")
                for ch in st.get("channels", []):
                    mark = "UP" if ch.get("listening") else ".."
                    lines.append(f"  t{ch['tier']}:{ch['port']} {mark}")
                r = st.get("router") or {}
                if r:
                    lines.append(f"  router:{r.get('port')} {'UP' if r.get('listening') else '..'} {r.get('selection') or ''}")
                lines.append("")
            self.query_one("#body", Static).update("\n".join(lines) or "(no uxplocal instances)")

    MonApp().run()
    return 0
