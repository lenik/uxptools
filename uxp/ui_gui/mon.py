"""wxPython monitor for uxplocal."""
from __future__ import annotations

from typing import TYPE_CHECKING

from uxp.core.instance import Role, list_instances
from uxp.lifecycle import ops
from uxp.monitor.local import collect_local_status

if TYPE_CHECKING:
    from uxp.core.instance import Instance


def run_mon_gui(inst: Instance | None, *, root: str) -> int:
    import wx

    class MonFrame(wx.Frame):
        def __init__(self):
            super().__init__(None, title="uxpmon — local", size=(720, 520))
            panel = wx.Panel(self)
            v = wx.BoxSizer(wx.VERTICAL)
            self.list = wx.ListBox(panel)
            self.detail = wx.TextCtrl(panel, style=wx.TE_MULTILINE | wx.TE_READONLY | wx.HSCROLL)
            btn_row = wx.BoxSizer(wx.HORIZONTAL)
            for label, handler in (
                ("Refresh", self.on_refresh),
                ("Up", self.on_up),
                ("Down", self.on_down),
                ("Restart", self.on_restart),
            ):
                b = wx.Button(panel, label=label)
                b.Bind(wx.EVT_BUTTON, handler)
                btn_row.Add(b, 0, wx.ALL, 4)
            v.Add(self.list, 0, wx.EXPAND | wx.ALL, 6)
            v.Add(btn_row, 0, wx.EXPAND)
            v.Add(self.detail, 1, wx.EXPAND | wx.ALL, 6)
            panel.SetSizer(v)
            self.instances = list_instances(Role.LOCAL, root=root)
            if inst:
                self.instances = [inst]
            self.list.Set([i.name for i in self.instances])
            if self.instances:
                self.list.SetSelection(0)
            self.list.Bind(wx.EVT_LISTBOX, lambda e: self.on_refresh(e))
            self.timer = wx.Timer(self)
            self.Bind(wx.EVT_TIMER, self.on_refresh, self.timer)
            self.timer.Start(2000)
            self.on_refresh(None)

        def current(self) -> Instance | None:
            i = self.list.GetSelection()
            if i == wx.NOT_FOUND or not self.instances:
                return None
            return self.instances[i]

        def on_refresh(self, _evt):
            cur = self.current()
            if not cur:
                self.detail.SetValue("(no instance)")
                return
            st = collect_local_status(cur)
            lines = [f"{st['name']} mode={st['mode']} remote={st.get('remote')}", ""]
            for ch in st.get("channels", []):
                lines.append(f"tier{ch['tier']} :{ch['port']}  {'UP' if ch['listening'] else 'DOWN'}")
            r = st.get("router") or {}
            if r:
                lines.append(f"router :{r.get('port')} {'UP' if r.get('listening') else 'DOWN'} sel={r.get('selection')}")
            lines += ["", "--- service ---", st.get("service") or ""]
            self.detail.SetValue("\n".join(lines))

        def on_up(self, _evt):
            cur = self.current()
            if cur:
                ops.up(cur)
                self.on_refresh(None)

        def on_down(self, _evt):
            cur = self.current()
            if cur:
                ops.down(cur)
                self.on_refresh(None)

        def on_restart(self, _evt):
            cur = self.current()
            if cur:
                ops.restart(cur)
                self.on_refresh(None)

    app = wx.App(False)
    MonFrame().Show()
    app.MainLoop()
    return 0
