import { Cable, RefreshCw, Save } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  api,
  type LocalPortRow,
  type PortConfig,
  type ServerTierPort,
} from "../api/client";
import OpBar from "../components/OpBar";

export default function PortsPage() {
  const [cfg, setCfg] = useState<PortConfig | null>(null);
  const [tiers, setTiers] = useState<ServerTierPort[]>([]);
  const [locals, setLocals] = useState<LocalPortRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setErr(null);
    try {
      const c = await api.ports();
      setCfg(c);
      setTiers(c.tiers.map((t) => ({ ...t })));
      setLocals(c.locals.map((l) => ({ ...l })));
    } catch (e) {
      setErr(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveServer(t: ServerTierPort) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const body: { remote_port: number; backend_port?: number } = {
        remote_port: Number(t.remote_port),
      };
      if (t.tier === 4 && t.backend_port != null) {
        body.backend_port = Number(t.backend_port);
      }
      const r = await api.setServerPort(t.tier, body);
      setMsg(
        `Tier ${t.tier} → :${r.remote_port}` +
          (r.backend_port ? ` (backend :${r.backend_port})` : "") +
          (r.updated?.length
            ? ` · instances ${r.updated.join(", ")}`
            : " · no instance files changed"),
      );
      await refresh();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveLocal(l: LocalPortRow) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await api.setLocalPortBase(l.name, Number(l.port_base));
      setMsg(`${r.name} PORT_BASE=${r.port_base} · router :${r.router_port}`);
      await refresh();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            <Cable size={22} aria-hidden />
            Ports
          </h1>
          <p>
            Edits write live instances under{" "}
            <span className="mono">{cfg?.instance_root || "/home/instance"}</span> only
            (uxplocal / uxpserv) — not <span className="mono">template/</span>. Saving a server
            port updates each local <span className="mono">REMOTE_PORT</span> and re-renders.
            {cfg?.formula ? ` Formula default: ${cfg.formula}.` : null}
          </p>
        </div>
        <OpBar
          busy={busy}
          actions={[
            {
              id: "refresh",
              label: "Refresh",
              icon: RefreshCw,
              onClick: () => void refresh(),
            },
          ]}
        />
      </div>

      {err && <div className="banner error">{err}</div>}
      {msg && <div className="banner ok">{msg}</div>}

      <section className="panel">
        <h2>Server ports</h2>
        <p className="panel-lead">
          Applied to live{" "}
          <span className="mono">
            {cfg?.servers?.length
              ? cfg.servers.map((s) => s.name).join(", ")
              : "uxpserv.* (when present)"}
          </span>{" "}
          and synced into each uxplocal tier env. Tier 4 public front stays :443 unless
          overridden; backend is the nginx→ss listen.
        </p>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Tier</th>
                <th>Label</th>
                <th>Listen</th>
                <th>Backend</th>
                <th>Default</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {tiers.map((t, i) => (
                <tr key={t.tier}>
                  <td className="mono">{t.tier}</td>
                  <td>
                    {t.label}
                    <div className="meta">{t.tech}</div>
                  </td>
                  <td>
                    <input
                      className="port-input mono"
                      type="number"
                      value={t.remote_port}
                      disabled={busy}
                      onChange={(e) => {
                        const next = [...tiers];
                        next[i] = { ...t, remote_port: Number(e.target.value) };
                        setTiers(next);
                      }}
                    />
                  </td>
                  <td>
                    {t.tier === 4 ? (
                      <input
                        className="port-input mono"
                        type="number"
                        value={t.backend_port ?? ""}
                        disabled={busy}
                        onChange={(e) => {
                          const next = [...tiers];
                          next[i] = { ...t, backend_port: Number(e.target.value) };
                          setTiers(next);
                        }}
                      />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="mono muted">
                    {t.default_remote_port}
                    {t.default_backend_port != null ? ` / ${t.default_backend_port}` : ""}
                  </td>
                  <td>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => void saveServer(t)}
                      title="Save and sync locals"
                    >
                      <Save size={14} aria-hidden />
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Local PORT_BASE</h2>
        <p className="panel-lead">
          SOCKS = PORT_BASE×10 + tier · router = PORT_BASE×10
        </p>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Instance</th>
                <th>Remote</th>
                <th>PORT_BASE</th>
                <th>Router</th>
                <th>SOCKS range</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {locals.map((l, i) => (
                <tr key={l.name}>
                  <td className="mono">{l.name}</td>
                  <td>{l.remote || l.remote_ip || "—"}</td>
                  <td>
                    <input
                      className="port-input mono"
                      type="number"
                      value={l.port_base}
                      disabled={busy}
                      onChange={(e) => {
                        const next = [...locals];
                        next[i] = { ...l, port_base: e.target.value };
                        setLocals(next);
                      }}
                    />
                  </td>
                  <td className="mono">{l.router_port ?? "—"}</td>
                  <td className="mono muted">
                    {l.socks_ports?.length
                      ? `${l.socks_ports[0]}–${l.socks_ports[l.socks_ports.length - 1]}`
                      : "—"}
                  </td>
                  <td>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => void saveLocal(l)}
                    >
                      <Save size={14} aria-hidden />
                      Save
                    </button>
                  </td>
                </tr>
              ))}
              {!locals.length && (
                <tr>
                  <td colSpan={6} className="muted">
                    no uxplocal under instance root
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
