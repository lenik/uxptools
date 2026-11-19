"""uxpsetup main GUI — deploy/uninstall serv + manage local connections."""
from __future__ import annotations

from typing import TYPE_CHECKING

import wx

from uxp import INSTANCE_ROOT_DEFAULT
from uxp.core.instance import Role, list_instances
from uxp.lifecycle import ops
from uxp.template.generate import create_instance, regenerate_instance

if TYPE_CHECKING:
    from uxp.cli_setup import SetupDefaults


def run_setup_gui(defaults: SetupDefaults | None = None) -> int:
    app = wx.App(False)
    frame = SetupFrame(defaults=defaults)
    frame.Show()
    app.MainLoop()
    return 0


class SetupFrame(wx.Frame):
    def __init__(self, defaults: SetupDefaults | None = None):
        title = "uxpsetup — uninstall" if (defaults and defaults.uninstall_mode) else "uxpsetup — uxptools"
        super().__init__(None, title=title, size=(880, 640))
        self.defaults = defaults
        nb = wx.Notebook(self)
        deploy = DeployPanel(nb, defaults=defaults)
        nb.AddPage(LocalPanel(nb, defaults=defaults), "Connections (uxplocal)")
        nb.AddPage(deploy, "Deploy / Uninstall (uxpserv)")
        nb.AddPage(HelpPanel(nb), "Help")
        if defaults and defaults.uninstall_mode:
            nb.SetSelection(1)
        sizer = wx.BoxSizer(wx.VERTICAL)
        sizer.Add(nb, 1, wx.EXPAND)
        self.SetSizer(sizer)


class LocalPanel(wx.Panel):
    def __init__(self, parent, defaults: SetupDefaults | None = None):
        super().__init__(parent)
        self.root = (defaults.root if defaults else None) or INSTANCE_ROOT_DEFAULT
        v = wx.BoxSizer(wx.VERTICAL)
        self.list = wx.ListBox(self)
        v.Add(self.list, 1, wx.EXPAND | wx.ALL, 6)
        form = wx.FlexGridSizer(0, 2, 6, 6)
        self.remote = wx.TextCtrl(self, value="jp1")
        self.port_base = wx.TextCtrl(self, value="5048")
        self.mode = wx.Choice(self, choices=["docker", "bare"])
        self.mode.SetSelection(0)
        self.suffix = wx.TextCtrl(self, value="")
        for label, w in (
            ("REMOTE", self.remote),
            ("PORT_BASE", self.port_base),
            ("MODE", self.mode),
            ("suffix (empty=auto)", self.suffix),
        ):
            form.Add(wx.StaticText(self, label=label), 0, wx.ALIGN_CENTER_VERTICAL)
            form.Add(w, 1, wx.EXPAND)
        form.AddGrowableCol(1)
        v.Add(form, 0, wx.EXPAND | wx.ALL, 6)
        row = wx.BoxSizer(wx.HORIZONTAL)
        for label, handler in (
            ("Refresh", self.refresh),
            ("Create", self.on_create),
            ("Regenerate", self.on_regen),
            ("Up", self.on_up),
            ("Down", self.on_down),
            ("Open uxpmon", self.on_mon),
        ):
            b = wx.Button(self, label=label)
            b.Bind(wx.EVT_BUTTON, handler)
            row.Add(b, 0, wx.ALL, 3)
        v.Add(row, 0, wx.ALL, 4)
        self.log = wx.TextCtrl(self, style=wx.TE_MULTILINE | wx.TE_READONLY | wx.HSCROLL, size=(-1, 120))
        v.Add(self.log, 0, wx.EXPAND | wx.ALL, 6)
        self.SetSizer(v)
        self.refresh(None)

    def refresh(self, _evt):
        self.instances = list_instances(Role.LOCAL, root=self.root)
        self.list.Set(
            [f"{i.name}  [{i.mode}]  remote={i.remote}  base={i.port_base}" for i in self.instances]
        )

    def _sel(self):
        i = self.list.GetSelection()
        if i == wx.NOT_FOUND:
            return None
        return self.instances[i]

    def on_create(self, _evt):
        try:
            suf = self.suffix.GetValue().strip() or None
            env = {
                "MODE": self.mode.GetStringSelection(),
                "REMOTE": self.remote.GetValue().strip(),
                "PORT_BASE": self.port_base.GetValue().strip(),
            }
            inst = create_instance(Role.LOCAL, suffix=suf, root=self.root, env=env)
            self.log.AppendText(f"created {inst.path}\n")
            self.refresh(None)
        except Exception as e:
            self.log.AppendText(f"error: {e}\n")

    def on_regen(self, _evt):
        cur = self._sel()
        if not cur:
            return
        try:
            inst = regenerate_instance(cur.path, root=self.root)
            self.log.AppendText(f"regenerated {inst.path}\n")
            self.refresh(None)
        except Exception as e:
            self.log.AppendText(f"error: {e}\n")

    def on_up(self, _evt):
        cur = self._sel()
        if cur:
            self.log.AppendText(f"up {cur.name} rc={ops.up(cur)}\n")

    def on_down(self, _evt):
        cur = self._sel()
        if cur:
            self.log.AppendText(f"down {cur.name} rc={ops.down(cur)}\n")

    def on_mon(self, _evt):
        from uxp.ui_gui.mon import run_mon_gui

        run_mon_gui(self._sel(), root=self.root)


class DeployPanel(wx.Panel):
    def __init__(self, parent, defaults: SetupDefaults | None = None):
        super().__init__(parent)
        self.root = (defaults.root if defaults else None) or INSTANCE_ROOT_DEFAULT
        self.defaults = defaults
        v = wx.BoxSizer(wx.VERTICAL)

        self.uninstall_chk = wx.CheckBox(self, label="Uninstall mode (-u)")
        if defaults and defaults.uninstall_mode:
            self.uninstall_chk.SetValue(True)
        v.Add(self.uninstall_chk, 0, wx.ALL, 8)

        form = wx.FlexGridSizer(0, 2, 6, 6)
        self.host = wx.TextCtrl(self, value=(defaults.host if defaults and defaults.host else ""))
        self.port = wx.TextCtrl(
            self, value=str(defaults.port) if defaults and defaults.port else "22"
        )
        self.user = wx.TextCtrl(self, value=(defaults.user if defaults and defaults.user else ""))
        self.password = wx.TextCtrl(
            self,
            value=(defaults.password if defaults and defaults.password else ""),
            style=wx.TE_PASSWORD,
        )
        self.sudo_pw = wx.TextCtrl(
            self,
            value=(defaults.sudo_password if defaults and defaults.sudo_password else ""),
            style=wx.TE_PASSWORD,
        )
        self.mode = wx.Choice(self, choices=["docker", "bare"])
        mode = (defaults.mode if defaults else "bare") or "bare"
        self.mode.SetSelection(1 if mode == "bare" else 0)
        self.suffix = wx.TextCtrl(
            self, value=(defaults.suffix if defaults and defaults.suffix else "1")
        )
        for label, w in (
            ("SSH host", self.host),
            ("port", self.port),
            ("user", self.user),
            ("password", self.password),
            ("sudo password", self.sudo_pw),
            ("MODE", self.mode),
            ("suffix", self.suffix),
        ):
            form.Add(wx.StaticText(self, label=label), 0, wx.ALIGN_CENTER_VERTICAL)
            form.Add(w, 1, wx.EXPAND)
        form.AddGrowableCol(1)
        v.Add(form, 0, wx.EXPAND | wx.ALL, 8)

        row = wx.BoxSizer(wx.HORIZONTAL)
        for label, handler in (
            ("List remote", self.on_list),
            ("Install / Deploy", self.on_deploy),
            ("Uninstall", self.on_uninstall),
            ("Open uxpdiag", self.on_diag),
        ):
            b = wx.Button(self, label=label)
            b.Bind(wx.EVT_BUTTON, handler)
            row.Add(b, 0, wx.ALL, 3)
        v.Add(row, 0, wx.ALL, 4)

        self.remote_list = wx.ListBox(self)
        v.Add(self.remote_list, 0, wx.EXPAND | wx.ALL, 6)
        self.log = wx.TextCtrl(self, style=wx.TE_MULTILINE | wx.TE_READONLY | wx.HSCROLL)
        v.Add(self.log, 1, wx.EXPAND | wx.ALL, 6)
        v.Add(wx.StaticText(self, label="Local uxpserv.*"), 0, wx.LEFT, 8)
        self.local_list = wx.ListBox(self)
        v.Add(self.local_list, 0, wx.EXPAND | wx.ALL, 6)
        self.SetSizer(v)
        self._refresh_local()
        if defaults and defaults.uninstall_mode:
            self.log.AppendText("Started in uninstall mode (-u). Use Uninstall button.\n")

    def _target(self):
        from uxp.deploy.ssh import SSHTarget

        port_s = self.port.GetValue().strip()
        return SSHTarget(
            host=self.host.GetValue().strip(),
            port=int(port_s) if port_s else None,
            user=self.user.GetValue().strip() or None,
            password=self.password.GetValue() or None,
            sudo_password=self.sudo_pw.GetValue() or None,
        )

    def _refresh_local(self):
        items = list_instances(Role.SERV, root=self.root)
        self.local_list.Set([f"{i.name} [{i.mode}]" for i in items])

    def on_list(self, _evt):
        try:
            from uxp.deploy.serv import list_remote_serv

            names = list_remote_serv(self._target())
            self.remote_list.Set(names)
            self.log.AppendText(f"remote: {', '.join(names) or '(none)'}\n")
        except Exception as e:
            self.log.AppendText(f"error: {e}\n")

    def on_deploy(self, _evt):
        if self.uninstall_chk.GetValue():
            self.on_uninstall(_evt)
            return
        try:
            from uxp.deploy.serv import deploy_serv

            suf = self.suffix.GetValue().strip() or None
            name = deploy_serv(
                self._target(),
                suffix=suf,
                mode=self.mode.GetStringSelection(),
                local_root=self.root,
            )
            self.log.AppendText(f"deployed {name}\n")
            self._refresh_local()
            self.on_list(None)
        except Exception as e:
            self.log.AppendText(f"error: {e}\n")

    def on_uninstall(self, _evt):
        try:
            from uxp.deploy.uninstall import uninstall_serv

            host = self.host.GetValue().strip()
            suf = self.suffix.GetValue().strip() or "1"
            name = f"uxpserv.{suf}"
            target = self._target() if host else None
            if target and not target.host:
                target = None
            uninstall_serv(
                name=name,
                mode=self.mode.GetStringSelection(),
                root=self.root,
                target=target,
            )
            self.log.AppendText(f"uninstalled {name}\n")
            self._refresh_local()
            if host:
                self.on_list(None)
        except Exception as e:
            self.log.AppendText(f"error: {e}\n")

    def on_diag(self, _evt):
        from uxp.ui_gui.diag import run_diag_gui

        items = list_instances(Role.SERV, root=self.root)
        run_diag_gui(items[0] if items else None, root=self.root)


class HelpPanel(wx.Panel):
    def __init__(self, parent):
        super().__init__(parent)
        text = (
            "uxptools\n\n"
            "uxpsetup  — GUI ( -b batch → uxpinstall, -u uninstall mode )\n"
            "uxpinstall — CLI (deploy / uninstall / create / …)\n"
            "uxpmon CODE — monitor uxplocal.CODE\n"
            "uxpdiag CODE — diagnose uxpserv.CODE\n"
            "uxpman — web UI (monitor + diagnose)\n\n"
            "Bare ≈ Docker image stack on the host; see docs/bare-vs-docker.md\n"
            "MODE=docker|bare. Docker is not wrapped in systemd.\n"
        )
        tc = wx.TextCtrl(self, value=text, style=wx.TE_MULTILINE | wx.TE_READONLY)
        s = wx.BoxSizer(wx.VERTICAL)
        s.Add(tc, 1, wx.EXPAND | wx.ALL, 8)
        self.SetSizer(s)
