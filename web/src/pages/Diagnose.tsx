import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Server,
  Shield,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type KnownRemote, type LogsResult, type ServStatus } from "../api/client";
import LogDialog from "../components/LogDialog";
import OpBar from "../components/OpBar";
import ProgressDialog, { type ProgressLine } from "../components/ProgressDialog";
import SortableTable, { type Column } from "../components/SortableTable";
import StatusBadge from "../components/StatusBadge";
import ViewToggle, { type ViewMode } from "../components/ViewToggle";
import { useLocale } from "../i18n/LocaleContext";

const VIEW_KEY = "uxp.view.diagnose";

export default function DiagnosePage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { host: hostParam } = useParams();
  const routeHost = hostParam ? decodeURIComponent(hostParam) : "";

  const [remotes, setRemotes] = useState<KnownRemote[]>([]);
  const [code, setCode] = useState("1");
  const [host, setHost] = useState("");
  const [user, setUser] = useState("");
  const [data, setData] = useState<ServStatus | null>(null);
  const [logs, setLogs] = useState<LogsResult | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [opMsg, setOpMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [progressTitle, setProgressTitle] = useState("");
  const [progressLines, setProgressLines] = useState<ProgressLine[]>([]);
  const [progressPct, setProgressPct] = useState(0);
  const [progressEta, setProgressEta] = useState<number | null>(null);
  const [progressElapsed, setProgressElapsed] = useState(0);
  const [progressDone, setProgressDone] = useState(false);
  const [progressOk, setProgressOk] = useState<boolean | null>(null);
  const [view, setView] = useState<ViewMode>(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as ViewMode) || "cards";
    } catch {
      return "cards";
    }
  });

  useEffect(() => {
    void api
      .instances()
      .then((i) => {
        setRemotes(Array.isArray(i.remotes) ? i.remotes : []);
      })
      .catch((e) => setErr(String(e)));
  }, []);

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
  const deployed = !!(data && (data.health || data.ports?.length || data.path));

  const run = useCallback(async () => {
    setBusy(true);
    setErr(null);
    setOpMsg(null);
    setProgressTitle(t("common.run"));
    setProgressLines([
      {
        channel: "stdout",
        text: host
          ? `Diagnosing uxpserv.${code} @ ${host}${user ? ` (user ${user})` : ""}…`
          : `Diagnosing uxpserv.${code}…`,
        elapsedMs: 0,
      },
    ]);
    setProgressPct(5);
    setProgressEta(null);
    setProgressElapsed(0);
    setProgressDone(false);
    setProgressOk(null);
    setProgressOpen(true);
    const started = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - started;
      setProgressElapsed(elapsed);
      setProgressPct(Math.min(90, 5 + Math.round(elapsed / 1000)));
    }, 500);
    try {
      const d = await api.diag(code, host || undefined, user || undefined);
      setData(d);
      setLogs(null);
      setProgressOk(true);
      setOpMsg(d.health?.headline || "Diagnose finished");
      setProgressLines((prev) => [
        ...prev,
        {
          channel: "stdout",
          text: d.health?.headline || "OK",
          elapsedMs: Date.now() - started,
        },
      ]);
    } catch (e) {
      setErr(String(e));
      setProgressOk(false);
      setProgressLines((prev) => [
        ...prev,
        { channel: "stderr", text: String(e), elapsedMs: Date.now() - started },
      ]);
    } finally {
      clearInterval(tick);
      setProgressPct(100);
      setProgressDone(true);
      setBusy(false);
    }
  }, [code, host, user, t]);

  useEffect(() => {
    if (!routeHost) return;
    void run();
  }, [routeHost, code, user]); // eslint-disable-line react-hooks/exhaustive-deps

  function changeView(v: ViewMode) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  }

  async function op(action: string) {
    if (action === "deploy") {
      if (!window.confirm(t("diag.deployConfirm", { host: host || routeHost }))) return;
    }
    if (action === "undeploy") {
      if (!window.confirm(t("diag.undeployConfirm", { host: host || routeHost }))) return;
    }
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
        setLogsOpen(true);
        setOpMsg(
          r.files?.length
            ? `Loaded ${r.files.length} log files`
            : "No log files yet (log/ created)",
        );
      } else if (action === "deploy" || action === "undeploy") {
        const label = action === "deploy" ? (deployed ? "Re-deploy" : "Deploy") : "Undeploy";
        const targetHost = host || routeHost;
        setProgressTitle(`${label} ${targetHost}`);
        setProgressLines([]);
        setProgressPct(1);
        setProgressEta(null);
        setProgressElapsed(0);
        setProgressDone(false);
        setProgressOk(null);
        setProgressOpen(true);
        const body = {
          host: targetHost,
          user: user || undefined,
          suffix: code,
          mode: "bare",
        };
        const streamer = action === "deploy" ? api.deployStream : api.undeployStream;
        const r = await streamer(body, {
          onLine: (d) => setProgressLines((prev) => [...prev, d]),
          onProgress: (d) => {
            setProgressPct(d.pct);
            setProgressEta(d.etaMs);
            setProgressElapsed(d.elapsedMs);
          },
          onDone: (d) => {
            setProgressDone(true);
            setProgressOk(d.ok);
            setProgressPct(100);
            setProgressElapsed(d.elapsedMs);
            setProgressEta(0);
          },
        });
        setOpMsg(
          r.ok || r.code === 0
            ? `${action} OK`
            : `${action} failed (rc=${r.code})`,
        );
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

  async function togglePort(tier: number | null | undefined, nextUp: boolean) {
    if (tier == null) {
      setErr("This port has no tier mapping");
      return;
    }
    const action = nextUp ? "up" : "down";
    setBusy(true);
    setErr(null);
    setOpMsg(null);
    try {
      const r = await api.lifeChannel(name, action, {
        tier,
        host: host || routeHost || undefined,
        user: user || undefined,
      });
      setOpMsg(
        r.ok || r.code === 0
          ? `tier ${tier} ${action} OK`
          : `tier ${tier} ${action} failed\n${r.err || r.out || ""}`,
      );
      await run();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  type PortRow = NonNullable<ServStatus["ports"]>[number];
  const portCols: Column<PortRow>[] = [
    {
      id: "port",
      header: "Port",
      sortValue: (p) => p.port,
      cell: (p) => <span className="mono">:{p.port}</span>,
    },
    { id: "tier", header: "Tier", sortValue: (p) => p.tier ?? 0, cell: (p) => p.tier ?? "—" },
    { id: "label", header: "Protocol", sortValue: (p) => p.label || "", cell: (p) => p.label },
    {
      id: "pid",
      header: "PID",
      sortValue: (p) => p.pid ?? 0,
      cell: (p) => <span className="mono">{p.pid ?? "—"}</span>,
    },
    {
      id: "process",
      header: "Process",
      sortValue: (p) => p.process || "",
      cell: (p) => <span className="mono">{p.process || "—"}</span>,
    },
    {
      id: "conn",
      header: "Reqs",
      sortValue: (p) => p.connections ?? 0,
      cell: (p) => <span className="mono">{p.connections ?? 0}</span>,
    },
    {
      id: "rx",
      header: "RX",
      sortValue: (p) => p.rx_bytes ?? 0,
      cell: (p) => <span className="mono">{p.rx_human || p.rxHuman || "—"}</span>,
    },
    {
      id: "tx",
      header: "TX",
      sortValue: (p) => p.tx_bytes ?? 0,
      cell: (p) => <span className="mono">{p.tx_human || p.txHuman || "—"}</span>,
    },
    {
      id: "state",
      header: "State",
      sortValue: (p) => (p.listening ? 1 : 0),
      cell: (p) => (
        <StatusBadge
          state={p.listening ? "up" : "down"}
          toggle={p.tier != null}
          disabled={busy || p.tier == null}
          title={
            p.tier == null
              ? "No tier for this port"
              : p.listening
                ? "Click to stop tier"
                : "Click to start tier"
          }
          onClick={
            p.tier != null
              ? () => {
                  if (busy) return;
                  void togglePort(p.tier, !p.listening);
                }
              : undefined
          }
        >
          {p.listening ? t("common.statusUp") : t("common.statusDown")}
        </StatusBadge>
      ),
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

  const remoteCols: Column<KnownRemote>[] = [
    {
      id: "host",
      header: t("diag.col.host"),
      sortValue: (r) => r.host,
      cell: (r) => (
        <Link className="mono" to={`/diag/${encodeURIComponent(r.host)}`}>
          {r.host}
        </Link>
      ),
    },
    {
      id: "ip",
      header: t("diag.col.ip"),
      sortValue: (r) => r.ip || "",
      cell: (r) => <span className="mono">{r.ip && r.ip !== r.host ? r.ip : "—"}</span>,
    },
    {
      id: "serv",
      header: t("diag.col.serv"),
      sortValue: (r) => r.suggested_serv || "",
      cell: (r) => <span className="mono">{r.suggested_serv || "uxpserv.1"}</span>,
    },
    {
      id: "user",
      header: t("diag.col.user"),
      sortValue: (r) => r.suggested_user || "",
      cell: (r) => r.suggested_user || "—",
    },
    {
      id: "via",
      header: t("diag.col.via"),
      sortValue: (r) => r.sources.map((s) => s.instance).join(", "),
      cell: (r) => r.sources.map((s) => s.instance).join(", "),
    },
    {
      id: "actions",
      header: t("diag.col.actions"),
      cell: (r) => (
        <button
          type="button"
          className="btn tiny primary"
          onClick={() => navigate(`/diag/${encodeURIComponent(r.host)}`)}
        >
          {t("diag.open")}
        </button>
      ),
    },
  ];

  const healthy = !!data?.health?.ok;
  const titleHost = routeHost || host || t("diag.title");

  return (
    <div>
      <div className="page-head">
        <div>
          {routeHost && (
            <p className="crumb">
              <Link to="/diag">{t("diag.title")}</Link>
              <span aria-hidden> / </span>
              <span className="mono">{routeHost}</span>
            </p>
          )}
          <h1>
            <Stethoscope size={26} aria-hidden />
            {routeHost ? titleHost : t("diag.title")}
          </h1>
          <p>
            {routeHost ? t("diag.subHost", { name }) : t("diag.sub")}
          </p>
        </div>
        <div className="toolbar">
          <button className="btn primary" disabled={busy} onClick={() => void run()}>
            <RefreshCw size={14} aria-hidden />
            {t("common.run")}
          </button>
        </div>
      </div>

      <section className="conn-panel">
        <h2>{t("diag.connection")}</h2>
        <div className="field-row">
          <input
            className="mono"
            placeholder={t("diag.code")}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <input
            placeholder={t("diag.host")}
            value={host}
            onChange={(e) => setHost(e.target.value)}
          />
          <input
            placeholder={t("diag.user")}
            value={user}
            onChange={(e) => setUser(e.target.value)}
          />
        </div>
      </section>

      <hr className="section-sep" />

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

      {!routeHost && (
        <section className="section" style={{ borderTop: "none", paddingTop: 0 }}>
          <div className="section-head">
            <h2>
              <Server size={16} aria-hidden />
              {t("diag.servers")}
            </h2>
            <ViewToggle value={view} onChange={changeView} />
          </div>
          {view === "table" ? (
            <SortableTable
              columns={remoteCols}
              rows={remotes}
              rowKey={(r) => r.host}
              defaultSort="host"
            />
          ) : (
            <div className="grid">
              {remotes.map((r) => {
                const title = r.host || r.ip || "?";
                const sub = r.ip && r.ip !== r.host ? r.ip : null;
                const via = r.sources.map((s) => s.instance).join(", ");
                return (
                  <Link
                    key={r.host}
                    to={`/diag/${encodeURIComponent(r.host)}`}
                    className="card card-select"
                    title={via}
                  >
                    <div className="card-top">
                      <h3 className="mono">{title}</h3>
                      <StatusBadge state="warn">{r.suggested_serv || "uxpserv.1"}</StatusBadge>
                    </div>
                    <div className="meta mono" style={{ fontSize: 12 }}>
                      {sub || "—"}
                      {r.suggested_user ? ` · ${r.suggested_user}` : ""}
                    </div>
                    <div className="meta">via {via || "—"}</div>
                    <div className="card-actions" onClick={(e) => e.preventDefault()}>
                      <button
                        className="btn tiny primary"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate(`/diag/${encodeURIComponent(r.host)}`);
                        }}
                      >
                        <Stethoscope size={12} aria-hidden />
                        {t("diag.open")}
                      </button>
                    </div>
                  </Link>
                );
              })}
              {!remotes.length && <div className="muted">{t("nav.noRemote")}</div>}
            </div>
          )}
        </section>
      )}

      {data && routeHost && (
        <div className="panel detail">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <h1 style={{ fontSize: 22 }}>{data.name || name}</h1>
              <p>{data.health?.headline}</p>
              {data.path && <p className="muted mono">{data.path}</p>}
              <p className="meta">
                {deployed ? t("diag.deployed") : t("diag.notDeployed")}
              </p>
            </div>
            <OpBar
              busy={busy}
              actions={[
                {
                  id: "deploy",
                  label: deployed ? t("common.redeploy") : t("common.deploy"),
                  primary: true,
                  icon: CloudUpload,
                  onClick: () => void op("deploy"),
                },
                {
                  id: "undeploy",
                  label: t("common.undeploy"),
                  danger: true,
                  icon: Trash2,
                  disabled: !host && !routeHost,
                  onClick: () => void op("undeploy"),
                },
                ...(data.remote
                  ? []
                  : [
                      {
                        id: "up",
                        label: t("common.start"),
                        primary: !healthy,
                        disabled: healthy,
                        icon: Play,
                        onClick: () => void op("up"),
                      },
                      {
                        id: "down",
                        label: t("common.stop"),
                        danger: true,
                        icon: Power,
                        onClick: () => void op("down"),
                      },
                      {
                        id: "restart",
                        label: t("common.restart"),
                        icon: RotateCcw,
                        onClick: () => void op("restart"),
                      },
                      {
                        id: "logs",
                        label: t("common.logs"),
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
                    ]),
              ]}
            />
          </div>

          {data.ports && (
            <section className="section">
              <h2>{t("diag.ports")}</h2>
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
                {t("diag.firewall")}{" "}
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
              <h2>{t("diag.processes")}</h2>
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
              <h2>{t("diag.connections")}</h2>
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
              <h2>{t("diag.sections")}</h2>
              {data.sections.map((s) => (
                <details key={s.id} className="fold" open={s.id === "listen" || s.id === "status"}>
                  <summary>{s.title}</summary>
                  <pre className="log-pre">{s.body || "(empty)"}</pre>
                </details>
              ))}
            </section>
          )}

        </div>
      )}

      <LogDialog
        open={logsOpen}
        title={`${name} logs`}
        subtitle={data?.path || host || routeHost}
        files={logs?.files || []}
        onClose={() => setLogsOpen(false)}
      />
      <ProgressDialog
        open={progressOpen}
        title={progressTitle}
        subtitle={host || routeHost}
        lines={progressLines}
        pct={progressPct}
        etaMs={progressEta}
        elapsedMs={progressElapsed}
        done={progressDone}
        ok={progressOk}
        onClose={() => setProgressOpen(false)}
      />
    </div>
  );
}
