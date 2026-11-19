import {
  AlertCircle,
  CheckCircle2,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Server,
  Shield,
  Stethoscope,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type KnownRemote, type LogsResult, type ServStatus } from "../api/client";
import LogViewer from "../components/LogViewer";
import OpBar from "../components/OpBar";
import SortableTable, { type Column } from "../components/SortableTable";
import StatusBadge from "../components/StatusBadge";

export default function DiagnosePage() {
  const { host: hostParam } = useParams();
  const routeHost = hostParam ? decodeURIComponent(hostParam) : "";

  const [remotes, setRemotes] = useState<KnownRemote[]>([]);
  const [code, setCode] = useState("1");
  const [host, setHost] = useState("");
  const [user, setUser] = useState("");
  const [data, setData] = useState<ServStatus | null>(null);
  const [logs, setLogs] = useState<LogsResult | null>(null);
  const [opMsg, setOpMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.instances()
      .then((i) => {
        setRemotes(Array.isArray(i.remotes) ? i.remotes : []);
      })
      .catch((e) => setErr(String(e)));
  }, []);

  // When navigating to /diag/:host — fill fields from remotes catalog
  useEffect(() => {
    if (!routeHost) {
      setHost("");
      setData(null);
      return;
    }
    setHost(routeHost);
    const hit = remotes.find((r) => r.host === routeHost);
    if (hit?.suggested_user) setUser(hit.suggested_user);
    if (hit?.suggested_serv) setCode(hit.suggested_serv.replace(/^uxpserv\./, ""));
  }, [routeHost, remotes]);

  const name = `uxpserv.${code}`;

  const run = useCallback(async () => {
    setBusy(true);
    setErr(null);
    setOpMsg(null);
    try {
      const d = await api.diag(code, host || undefined, user || undefined);
      setData(d);
      setLogs(null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }, [code, host, user]);

  // Auto-run when a remote is selected via route
  useEffect(() => {
    if (!routeHost) return;
    void run();
  }, [routeHost, code, user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function op(action: string) {
    setBusy(true);
    setErr(null);
    setOpMsg(null);
    try {
      if (action.startsWith("nft-")) {
        const nftAction = action.replace(/^nft-/, "");
        const r = await api.nft(name, nftAction);
        setOpMsg(
          r.ok || r.code === 0
            ? `nft ${nftAction} OK\n${r.out || ""}`
            : `nft ${nftAction} failed\n${r.err || r.out || ""}`,
        );
      } else if (action === "logs") {
        const r = (await api.life(name, "logs")) as LogsResult;
        setLogs(r);
        setOpMsg(`Loaded ${r.files?.length || 0} log files`);
      } else {
        const r = (await api.life(name, action)) as {
          ok?: boolean;
          code?: number;
          out?: string;
          err?: string;
        };
        setOpMsg(
          r.ok || r.code === 0
            ? `${action} OK\n${r.out || ""}`
            : `${action} failed (rc=${r.code})\n${r.err || r.out || ""}`,
        );
      }
      await run();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  type PortRow = NonNullable<ServStatus["ports"]>[number];
  const portCols: Column<PortRow>[] = [
    { id: "port", header: "Port", sortValue: (p) => p.port, cell: (p) => <span className="mono">:{p.port}</span> },
    { id: "tier", header: "Tier", sortValue: (p) => p.tier ?? 0, cell: (p) => p.tier ?? "—" },
    { id: "label", header: "Protocol", sortValue: (p) => p.label || "", cell: (p) => p.label },
    { id: "priority", header: "Priority", sortValue: (p) => p.priority || "", cell: (p) => p.priority },
    {
      id: "state",
      header: "State",
      sortValue: (p) => (p.listening ? 1 : 0),
      cell: (p) => (
        <StatusBadge state={p.listening ? "up" : "down"}>{p.listening ? "UP" : "DOWN"}</StatusBadge>
      ),
    },
    {
      id: "detail",
      header: "Detail",
      sortValue: (p) => p.summary || "",
      cell: (p) => <span className="muted">{p.summary}</span>,
    },
  ];

  type ProcRow = { user: string; pid: string; cpu: string; mem: string; cmd: string };
  const procCols: Column<ProcRow>[] = [
    { id: "user", header: "User", sortValue: (r) => r.user, cell: (r) => r.user },
    {
      id: "pid",
      header: "PID",
      sortValue: (r) => Number(r.pid) || 0,
      cell: (r) => <span className="mono">{r.pid}</span>,
    },
    {
      id: "cpu",
      header: "CPU",
      sortValue: (r) => Number(r.cpu) || 0,
      cell: (r) => <span className="mono">{r.cpu}</span>,
    },
    {
      id: "mem",
      header: "MEM",
      sortValue: (r) => Number(r.mem) || 0,
      cell: (r) => <span className="mono">{r.mem}</span>,
    },
    {
      id: "cmd",
      header: "Command",
      sortValue: (r) => r.cmd,
      cell: (r) => <span className="mono wrap">{r.cmd}</span>,
    },
  ];

  type ConnRow = { state: string; local: string; peer: string };
  const connCols: Column<ConnRow>[] = [
    { id: "state", header: "State", sortValue: (r) => r.state, cell: (r) => r.state },
    {
      id: "local",
      header: "Local",
      sortValue: (r) => r.local,
      cell: (r) => <span className="mono">{r.local}</span>,
    },
    {
      id: "peer",
      header: "Peer",
      sortValue: (r) => r.peer,
      cell: (r) => <span className="mono">{r.peer}</span>,
    },
  ];

  const healthy = !!data?.health?.ok;
  const titleHost = routeHost || host || "Diagnose";

  return (
    <div>
      <div className="page-head">
        <div>
          {routeHost && (
            <p className="crumb">
              <Link to="/diag">Diagnose</Link>
              <span aria-hidden> / </span>
              <span className="mono">{routeHost}</span>
            </p>
          )}
          <h1>
            <Stethoscope size={26} aria-hidden />
            {routeHost ? titleHost : "Diagnose"}
          </h1>
          <p>
            {routeHost
              ? `Remote from local instance dirs · ${name}`
              : "Pick a server under Diagnose, or run a local/manual diagnose"}
          </p>
        </div>
        <div className="toolbar">
          <button className="btn primary" disabled={busy} onClick={() => void run()}>
            <RefreshCw size={14} aria-hidden />
            Run diagnose
          </button>
        </div>
      </div>

      {!routeHost && remotes.length > 0 && (
        <section className="section" style={{ marginBottom: 16, borderTop: "none", paddingTop: 0 }}>
          <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>
            <Server size={16} aria-hidden />
            Servers found in local instance dirs
          </h2>
          <div className="remote-list">
            {remotes.map((r) => {
              const title = r.host || r.ip || "?";
              const sub = r.ip && r.ip !== r.host ? r.ip : null;
              return (
                <Link
                  key={r.host}
                  to={`/diag/${encodeURIComponent(r.host)}`}
                  className="remote-chip"
                  title={r.sources.map((s) => s.instance).join(", ")}
                >
                  <span className="host">
                    <Server size={14} aria-hidden />
                    {title}
                  </span>
                  <span className="sub">
                    {sub ? `${sub} · ` : ""}
                    {r.suggested_serv || "uxpserv.1"}
                    {r.suggested_user ? ` · ${r.suggested_user}` : ""} · via{" "}
                    {r.sources.map((s) => s.instance).join(", ")}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="field-row">
        <input
          className="mono"
          placeholder="serv code (e.g. 1)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <input
          placeholder="SSH host"
          value={host}
          onChange={(e) => setHost(e.target.value)}
        />
        <input placeholder="SSH user" value={user} onChange={(e) => setUser(e.target.value)} />
      </div>

      {err && (
        <div className="err">
          <AlertCircle size={16} aria-hidden />
          {err}
        </div>
      )}
      {opMsg && (
        <div className="ok-msg">
          <CheckCircle2 size={16} aria-hidden />
          {opMsg}
        </div>
      )}

      {data && (
        <div className="panel detail">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <h1 style={{ fontSize: 22 }}>{data.name || name}</h1>
              <p>{data.health?.headline}</p>
              {data.path && <p className="muted mono">{data.path}</p>}
            </div>
            {!data.remote && (
              <OpBar
                busy={busy}
                actions={[
                  {
                    id: "up",
                    label: "Start",
                    primary: !healthy,
                    disabled: healthy,
                    icon: Play,
                    onClick: () => void op("up"),
                  },
                  {
                    id: "down",
                    label: "Stop",
                    danger: true,
                    icon: Power,
                    onClick: () => void op("down"),
                  },
                  {
                    id: "restart",
                    label: "Restart",
                    icon: RotateCcw,
                    onClick: () => void op("restart"),
                  },
                  {
                    id: "logs",
                    label: "Logs",
                    icon: ScrollText,
                    onClick: () => void op("logs"),
                  },
                  {
                    id: "nft-status",
                    label: "nft status",
                    icon: Shield,
                    onClick: () => void op("nft-status"),
                  },
                  {
                    id: "nft-load",
                    label: "nft load",
                    icon: Shield,
                    onClick: () => void op("nft-load"),
                  },
                  {
                    id: "nft-unload",
                    label: "nft unload",
                    danger: true,
                    icon: Shield,
                    onClick: () => void op("nft-unload"),
                  },
                ]}
              />
            )}
          </div>

          {data.ports && (
            <section className="section">
              <h2>Listen ports</h2>
              <SortableTable
                columns={portCols}
                rows={data.ports}
                rowKey={(p) => String(p.port)}
                defaultSort="port"
              />
            </section>
          )}

          {data.nft && (
            <section className="section">
              <h2>
                <Shield size={16} aria-hidden />
                Firewall (nftconf){" "}
                <StatusBadge state={data.nft.loaded ? "up" : "warn"}>
                  {data.nft.loaded ? "LOADED" : "NOT LOADED / UNKNOWN"}
                </StatusBadge>
              </h2>
              {data.nft.rules?.length ? (
                <ul className="result-list">
                  {data.nft.rules.map((r, i) => (
                    <li key={i}>
                      <StatusBadge state={r.status === "on" ? "up" : "warn"}>{r.status}</StatusBadge>{" "}
                      <span className="mono">
                        {r.action} {r.spec}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <pre className="log-pre">{data.nft.raw || "(empty)"}</pre>
              )}
            </section>
          )}

          {data.processes && (
            <section className="section">
              <h2>Processes</h2>
              {data.processes.rows?.length ? (
                <SortableTable
                  columns={procCols}
                  rows={data.processes.rows}
                  rowKey={(r) => r.pid + r.cmd}
                  defaultSort="cpu"
                  defaultDir="desc"
                />
              ) : (
                <pre className="log-pre">{data.processes.raw || "(none)"}</pre>
              )}
            </section>
          )}

          {data.connections && (
            <section className="section">
              <h2>Connections</h2>
              {data.connections.rows?.length ? (
                <SortableTable
                  columns={connCols}
                  rows={data.connections.rows}
                  rowKey={(r, i) => `${r.local}-${r.peer}-${i}`}
                  defaultSort="state"
                />
              ) : (
                <p className="muted">No matching connections</p>
              )}
            </section>
          )}

          {data.sections && (
            <section className="section">
              <h2>Remote report sections</h2>
              {data.sections.map((s) => (
                <details key={s.id} className="fold" open={s.id === "listen" || s.id === "status"}>
                  <summary>{s.title}</summary>
                  <pre className="log-pre">{s.body || "(empty)"}</pre>
                </details>
              ))}
            </section>
          )}

          {logs && (
            <section className="section">
              <h2>
                <ScrollText size={16} aria-hidden />
                Logs
              </h2>
              <LogViewer files={logs.files || []} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
