"""wxPython diagnose for uxpserv."""
from __future__ import annotations

from typing import TYPE_CHECKING

from uxp.core.instance import Role, list_instances
from uxp.diagnose.serv import collect_serv_status
from uxp.lifecycle import ops

if TYPE_CHECKING:
    from uxp.core.instance import Instance


def run_diag_gui(inst: Instance | None, *, root: str) -> int:
    import wx

    class DiagFrame(wx.Frame):
        def __init__(self):
            super().__init__(None, title="uxpdiag — serv", size=(780, 560))
            panel = wx.Panel(self)
            v = wx.BoxSizer(wx.VERTICAL)
            self.list = wx.ListBox(panel)
            self.detail = wx.TextCtrl(panel, style=wx.TE_MULTILINE | wx.TE_READONLY | wx.HSCROLL)
            btn_row = wx.BoxSizer(wx.HORIZONTAL)
            for label, handler in (
                ("Refresh", self.on_refresh),
                ("Up", lambda e: self._life(ops.up)),
                ("Down", lambda e: self._life(ops.down)),
                ("Restart", lambda e: self._life(ops.restart)),
            ):
                b = wx.Button(panel, label=label)
                b.Bind(wx.EVT_BUTTON, handler)
                btn_row.Add(b, 0, wx.ALL, 4)
            v.Add(self.list, 0, wx.EXPAND | wx.ALL, 6)
            v.Add(btn_row, 0, wx.EXPAND)
            v.Add(self.detail, 1, wx.EXPAND | wx.ALL, 6)
            panel.SetSizer(v)
            self.instances = list_instances(Role.SERV, root=root)
            if inst and all(i.name != inst.name for i in self.instances):
                self.instances = [inst] + self.instances
            self.list.Set([i.name for i in self.instances])
            if self.instances:
                names = [i.name for i in self.instances]
                if inst and inst.name in names:
                    self.list.SetSelection(names.index(inst.name))
                else:
                    self.list.SetSelection(0)
            self.timer = wx.Timer(self)
            self.Bind(wx.EVT_TIMER, self.on_refresh, self.timer)
            self.timer.Start(3000)
            self.on_refresh(None)

        def current(self):
            i = self.list.GetSelection()
            if i == wx.NOT_FOUND:
                return None
            return self.instances[i]

        def on_refresh(self, _evt):
            cur = self.current()
            if not cur:
                return
            st = collect_serv_status(cur)
            lines = [f"{st['name']} mode={st['mode']}", ""]
            for p in st.get("ports", []):
                lines.append(f":{p['port']}  {'UP' if p['listening'] else 'DOWN'}")
            lines += ["", "--- service ---", st.get("service") or "", "", "--- nft ---", st.get("nft") or ""]
            lines += ["", "--- processes ---", st.get("processes") or ""]
            self.detail.SetValue("\n".join(lines))

        def _life(self, fn):
            cur = self.current()
            if cur:
                fn(cur)
                self.on_refresh(None)

    app = wx.App(False)
    DiagFrame().Show()
    app.MainLoop()
    return 0
