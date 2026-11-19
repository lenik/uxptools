"""TUI for uxpdiag (serv)."""
from __future__ import annotations

import time
from typing import TYPE_CHECKING

from uxp.diagnose.serv import collect_serv_status

if TYPE_CHECKING:
    from uxp.core.instance import Instance


def run_diag_tui(inst: Instance, *, root: str) -> int:
    try:
        return _textual_diag(inst)
    except Exception:
        return _plain_diag(inst)


def _plain_diag(inst: Instance) -> int:
    print("uxpdiag TUI (plain). Ctrl+C to exit.\n")
    try:
        while True:
            st = collect_serv_status(inst)
            print(f"{st['name']} mode={st['mode']}")
            for p in st.get("ports", []):
                print(f"  :{p['port']}  {'UP' if p['listening'] else 'DOWN'}")
            print("--- service ---")
            print(st.get("service", "")[:800])
            print("--- nft ---")
            print((st.get("nft") or "")[:400])
            time.sleep(3)
            print("\033[2J\033[H", end="")
    except KeyboardInterrupt:
        print()
        return 0


def _textual_diag(inst: Instance) -> int:
    from textual.app import App, ComposeResult
    from textual.widgets import Footer, Header, Static

    class DiagApp(App):
        BINDINGS = [("q", "quit", "Quit"), ("r", "refresh", "Refresh")]

        def compose(self) -> ComposeResult:
            yield Header()
            yield Static(id="body")
            yield Footer()

        def on_mount(self) -> None:
            self.set_interval(3.0, self.action_refresh)
            self.action_refresh()

        def action_refresh(self) -> None:
            st = collect_serv_status(inst)
            lines = [f"{st['name']} mode={st['mode']}", "ports:"]
            for p in st.get("ports", []):
                lines.append(f"  :{p['port']} {'UP' if p['listening'] else '..'}")
            lines += ["", "service:", st.get("service", "")[:1000], "", "nft:", (st.get("nft") or "")[:500]]
            self.query_one("#body", Static).update("\n".join(lines))

    DiagApp().run()
    return 0
