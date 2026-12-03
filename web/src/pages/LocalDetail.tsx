import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Copy,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Radar,
  HardDriveDownload,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  api,
  type LocalStatus,
  type LogsResult,
  type OsServiceState,
  type ProbeResult,
  type ProbeRow,
} from "../api/client";
import ChannelTable from "../components/ChannelTable";
import LogDialog from "../components/LogDialog";
import OpBar from "../components/OpBar";
import ProgressDialog, { type ProgressLine } from "../components/ProgressDialog";
import ProbeMatrix from "../components/ProbeMatrix";
import ProbeTable from "../components/ProbeTable";
import StatusBadge from "../components/StatusBadge";
import TierDots, { type TierMenuTarget } from "../components/TierDots";

type Notice = { kind: "ok" | "err"; text: string };

function parseSocksPort(server?: string | null): number | null {
  if (!server) return null;
  // socks=127.0.0.1:PORT  |  127.0.0.1:PORT  |  http://127.0.0.1:PORT
  const m =
    /(?:socks[45]?=)?(?:https?:\/\/)?(?:127\.0\.0\.1|localhost):(\d+)/i.exec(server) ||
    /:(\d+)\s*$/.exec(server);
  return m ? Number(m[1]) : null;
}

export default function LocalDetailPage() {
  const { name: rawName } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const name = decodeURIComponent(rawName || "");
  const code = name.replace(/^uxplocal\./, "");

  const [data, setData] = useState<LocalStatus | null>(null);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probeRows, setProbeRows] = useState<ProbeRow[]>([]);
  const [logs, setLogs] = useState<LogsResult | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [probeOpen, setProbeOpen] = useState(false);
  const [probeLines, setProbeLines] = useState<ProgressLine[]>([]);
  const [probePct, setProbePct] = useState(0);
  const [probeEta, setProbeEta] = useState<number | null>(null);
  const [probeElapsed, setProbeElapsed] = useState(0);
  const [probeDone, setProbeDone] = useState(false);
  const [probeOk, setProbeOk] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [svcOpen, setSvcOpen] = useState(false);
  const [svcTitle, setSvcTitle] = useState("");
  const [svcLines, setSvcLines] = useState<ProgressLine[]>([]);
  const [svcPct, setSvcPct] = useState(0);
  const [svcEta, setSvcEta] = useState<number | null>(null);
  const [svcElapsed, setSvcElapsed] = useState(0);
  const [svcDone, setSvcDone] = useState(false);
  const [svcOk, setSvcOk] = useState<boolean | null>(null);
  const [sysProxyPort, setSysProxyPort] = useState<number | null>(null);
  const [defaultNodePort, setDefaultNodePort] = useState<number | null>(null);
  const channelsRef = useRef<HTMLElement | null>(null);
  const probeOnce = useRef(params.get("probe") === "1");
  const focusTier = params.get("tier");

  function showOk(text: string) {
    setCopied(false);
    setNotice({ kind: "ok", text });
  }
  function showErr(text: string) {
    setCopied(false);
    setNotice({ kind: "err", text });
  }
  async function copyNotice() {
    if (!notice?.text) return;
    try {
      await navigator.clipboard.writeText(notice.text);
      setCopied(true);
    } catch {
      /* ignore */
    }
  }

  async function runProbe() {
    setBusy(true);
    setNotice(null);
    setLogs(null);
    setProbeLines([]);
    setProbeRows([]);
    setProbe(null);
    setProbePct(1);
    setProbeEta(null);
    setProbeElapsed(0);
    setProbeDone(false);
    setProbeOk(null);
    setProbeOpen(true);
    try {
      const box: { summary: ProbeResult | null; rows: ProbeRow[] } = { summary: null, rows: [] };
      const { ok } = await api.probeStream(code, {
        onLine: (d) => setProbeLines((prev) => [...prev, d]),
        onRow: (d) => {
          const row = d as ProbeRow;
          box.rows.push(row);
          setProbeRows((prev) => [...prev, row]);
        },
        onProgress: (d) => {
          setProbePct(d.pct);
          setProbeEta(d.etaMs);
          setProbeElapsed(d.elapsedMs);
        },
        onSummary: (d) => {
          box.summary = d;
          setProbe(d);
          if (d.results?.length) setProbeRows(d.results);
        },
        onDone: (d) => {
          setProbeDone(true);
          setProbeOk(d.ok);
          setProbePct(100);
          setProbeElapsed(d.elapsedMs);
          setProbeEta(0);
          // Ensure page table has rows even if summary SSE was dropped
          if (!box.summary && box.rows.length) {
            const okN = box.rows.filter((r) => r.ok).length;
            setProbe({
              name: `uxplocal.${code}`,
              ok: okN > 0,
              results: box.rows,
              summary: {
                total: box.rows.length,
                ok: okN,
                fail: box.rows.length - okN,
                okRate: box.rows.length
                  ? Math.round((okN / box.rows.length) * 1000) / 10
                  : 0,
              },
            });
          }
        },
      });
      const summary = box.summary;
      const rows = summary?.results?.length ? summary.results : box.rows;
      const okN = rows.filter((r) => r.ok).length;
      if (summary?.error) {
        showErr(`Probe: ${summary.error}`);
      } else if (rows.length) {
        const rate = Math.round((okN / rows.length) * 1000) / 10;
        showOk(`Probe: ${okN}/${rows.length} ok (${rate}%)`);
      } else {
        (ok ? showOk : showErr)(ok ? "Probe OK" : "Probe finished with failures");
      }
    } catch (e) {
      setProbeDone(true);
      setProbeOk(false);
      showErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!code) return;
    try {
      await api.monStream(
        code,
        {
          onMeta: (d) => {
            setData((prev) => {
              const soft = prev?.name === d.name;
              return {
                ...d,
                // Soft refresh: keep prior pads/rows until replacements stream in.
                channels: soft ? prev.channels || [] : [],
                router: soft ? prev.router : d.router,
              };
            });
          },
          onChannel: ({ channel, health }) => {
            setData((prev) => {
              if (!prev) {
                return {
                  name,
                  path: "",
                  mode: "",
                  channels: [channel],
                  health: health || {
                    ok: !!channel.listening,
                    complete: false,
                    headline: "Scanning…",
                  },
                };
              }
              const rest = (prev.channels || []).filter((c) => c.tier !== channel.tier);
              const channels = [...rest, channel].sort((a, b) => a.tier - b.tier);
              return {
                ...prev,
                channels,
                health: health
                  ? {
                      ...prev.health,
                      ...health,
                      ok: health.ok ?? prev.health?.ok ?? false,
                      headline: health.headline || prev.health?.headline || "",
                    }
                  : prev.health,
              };
            });
          },
          onRouter: ({ router }) => {
            setData((prev) => (prev ? { ...prev, router: router || undefined } : prev));
          },
          onDone: (d) => setData(d),
          onError: (e) => setNotice((prev) => prev ?? { kind: "err", text: e }),
        },
        { signal },
      );
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      // Keep sticky op notices; only surface load failure if nothing else shown.
      setNotice((prev) => prev ?? { kind: "err", text: String(e) });
    }
  }, [code, name]);

  useEffect(() => {
    setData(null);
    setProbe(null);
    setLogs(null);
    setNotice(null);
    let cancelled = false;
    let inFlight = false;
    let abort: AbortController | null = null;
    const tick = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      abort = new AbortController();
      try {
        await refresh(abort.signal);
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
      abort?.abort();
    };
  }, [refresh]);

  async function life(action: string) {
    if (!data) return;
    setBusy(true);
    setNotice(null);
    try {
      if (action === "probe") {
        await runProbe();
        return;
      } else if (action === "logs") {
        const r = (await api.life(data.name, "logs")) as LogsResult;
        setLogs(r);
        setLogsOpen(true);
        setProbe(null);
        showOk(
          r.files?.length
            ? `Loaded ${r.files.length} log files`
            : "No log files yet (log/ created)",
        );
      } else {
        const r = (await api.life(data.name, action)) as {
          ok?: boolean;
          out?: string;
          err?: string;
          code?: number;
        };
        if (r.ok || r.code === 0) showOk(`${action} OK`);
        else showErr(`${action} failed (rc=${r.code})\n${r.err || r.out || ""}`);
        await refresh();
      }
    } catch (e) {
      showErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleChannel(opts: { tier?: number; router?: boolean }, nextUp: boolean) {
    if (!data) return;
    const action = nextUp ? "up" : "down";
    const label = opts.router ? "router" : `tier ${opts.tier}`;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.lifeChannel(data.name, action, opts);
      if (r.ok || r.code === 0) showOk(`${label} ${action} OK`);
      else showErr(`${label} ${action} failed\n${r.err || r.out || ""}`);
      await refresh();
    } catch (e) {
      showErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!probeOnce.current || !data || busy) return;
    probeOnce.current = false;
    setParams({}, { replace: true });
    void runProbe();
  }, [data?.name, busy, code, setParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = !!data?.health?.ok;
  const complete = !!data?.health?.complete;
  const osService: OsServiceState | null | undefined = data?.os_service || data?.osService;
  const osState = (osService?.state || "not_installed").toLowerCase();
  const container = data?.container;
  const isContainer =
    (data?.mode || "").toLowerCase() === "docker" || !!container?.present;
  // OS service install/remove only when not living as a Docker container.
  const showServiceOps = !isContainer;

  function osBadgeState(s: string): "up" | "down" | "warn" {
    if (s === "running") return "up";
    if (s === "partial" || s === "failed") return "warn";
    return "down";
  }

  function osLabel(s: string): string {
    if (s === "not_installed") return "not installed";
    return s;
  }

  useEffect(() => {
    void api
      .sysProxy()
      .then((p) => setSysProxyPort(p.enabled ? parseSocksPort(p.server) : null))
      .catch(() => setSysProxyPort(null));
    void api
      .getSettings()
      .then((s) => setDefaultNodePort(s.default_node?.port ?? null))
      .catch(() => setDefaultNodePort(null));
  }, []);

  useEffect(() => {
    if (!focusTier || !data) return;
    channelsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusTier, data?.name]);

  async function serviceOp(action: "install" | "remove") {
    if (!data) return;
    if (action === "remove") {
      if (!window.confirm(`Remove OS services for ${data.name}?`)) return;
    }
    setBusy(true);
    setNotice(null);
    setSvcTitle(action === "install" ? "Installing OS services…" : "Removing OS services…");
    setSvcLines([{ channel: "stdout", text: `${action} ${data.name}…`, elapsedMs: 0 }]);
    setSvcPct(3);
    setSvcEta(null);
    setSvcElapsed(0);
    setSvcDone(false);
    setSvcOk(null);
    setSvcOpen(true);
    try {
      const { ok, code } = await api.lifeStream(data.name, action, {
        onLine: (d) => setSvcLines((prev) => [...prev, d]),
        onProgress: (d) => {
          setSvcPct(d.pct);
          setSvcEta(d.etaMs);
          setSvcElapsed(d.elapsedMs);
        },
        onDone: (d) => {
          setSvcDone(true);
          setSvcOk(d.ok);
          setSvcPct(100);
          setSvcElapsed(d.elapsedMs);
          setSvcEta(0);
        },
      });
      if (ok) {
        const where =
          data.mode === "win32"
            ? "Windows Services (services.msc) — 10 tiers + router"
            : "systemd system units — 10 tiers + router";
        showOk(`${action} OK — ${where}`);
      } else {
        showErr(`${action} failed (rc=${code}). See progress log.`);
      }
      await refresh();
    } catch (e) {
      setSvcDone(true);
      setSvcOk(false);
      showErr(`${action} failed\n${String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function onTierOpen(target: TierMenuTarget) {
    const id = target.kind === "router" ? "router" : String(target.tier);
    navigate(`/local/${encodeURIComponent(name)}/channel/${id}`);
  }

  async function onSetDefault(target: TierMenuTarget) {
    if (!target.port || !name) {
      showErr("No local port for this tier");
      return;
    }
    setBusy(true);
    try {
      const r = await api.setDefaultNode({
        instance: name,
        kind: target.kind,
        tier: target.kind === "tier" ? target.tier : null,
        port: target.port,
        host: "127.0.0.1",
        label: target.kind === "tier" ? target.label : "router",
      });
      if (r.ok === false) {
        showErr(r.error || "set default failed");
        return;
      }
      setDefaultNodePort(target.port);
      const who =
        target.kind === "router" ? "router" : `tier ${target.tier}${target.label ? ` (${target.label})` : ""}`;
      showOk(`Default node → ${who} :${target.port}`);
    } catch (e) {
      showErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!name) {
    return <div className="err">Missing local name</div>;
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="crumb">
            <Link to="/">Monitor</Link>
            <span aria-hidden> / </span>
            <span className="mono">{name}</span>
          </p>
          <h1>
            <Activity size={26} aria-hidden />
            {name}
          </h1>
          <p>{data?.health?.headline || "Loading…"}</p>
          {data?.path && <p className="muted mono">{data.path}</p>}
        </div>
        <div className="toolbar">
          <button className="btn" onClick={() => void refresh()} disabled={busy}>
            <RefreshCw size={14} aria-hidden />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className={`notice-banner ${notice.kind === "err" ? "err" : "ok-msg"}`} role="status">
          <div className="notice-body">
            {notice.kind === "err" ? (
              <AlertCircle size={16} aria-hidden />
            ) : (
              <CheckCircle2 size={16} aria-hidden />
            )}
            <pre className="notice-text">{notice.text}</pre>
          </div>
          <div className="notice-actions">
            <button type="button" className="btn tiny" onClick={() => void copyNotice()} title="Copy">
              <Copy size={12} aria-hidden />
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              className="btn tiny"
              onClick={() => setNotice(null)}
              title="Dismiss"
            >
              <X size={12} aria-hidden />
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!data && !notice ? (
        <p className="muted">Loading report for {name}…</p>
      ) : !data ? null : (
        <div className="panel detail">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <StatusBadge state={ok ? "up" : "down"}>
                {ok ? (complete ? "HEALTHY" : "UP") : "DOWN"}
              </StatusBadge>
              <div style={{ marginTop: 10 }}>
                <TierDots
                  channels={data.channels || []}
                  router={data.router}
                  systemProxyPort={sysProxyPort}
                  defaultNodePort={defaultNodePort}
                  grow
                  onOpen={(t) => onTierOpen(t)}
                  onSetDefault={(t) => void onSetDefault(t)}
                />
              </div>
            </div>
            <OpBar
              busy={busy}
              actions={[
                {
                  id: "up",
                  label: "Start (up)",
                  primary: !ok,
                  disabled: ok,
                  icon: Play,
                  onClick: () => void life("up"),
                },
                {
                  id: "down",
                  label: "Stop (down)",
                  danger: true,
                  icon: Power,
                  onClick: () => void life("down"),
                },
                {
                  id: "restart",
                  label: "Restart",
                  icon: RotateCcw,
                  onClick: () => void life("restart"),
                },
                {
                  id: "probe",
                  label: "Probe",
                  icon: Radar,
                  onClick: () => void life("probe"),
                },
                {
                  id: "logs",
                  label: "View logs",
                  icon: ScrollText,
                  onClick: () => void life("logs"),
                },
                {
                  id: "status",
                  label: "Status",
                  icon: Activity,
                  onClick: () => void life("status"),
                },
                ...(showServiceOps
                  ? [
                      {
                        id: "install",
                        label:
                          osState === "not_installed" ? "Install service" : "Reinstall service",
                        icon: HardDriveDownload,
                        onClick: () => void serviceOp("install"),
                      },
                      {
                        id: "remove",
                        label: "Remove service",
                        danger: true as const,
                        disabled: osState === "not_installed",
                        icon: Trash2,
                        onClick: () => void serviceOp("remove"),
                      },
                    ]
                  : []),
              ]}
            />
          </div>

          <section className="section">
            <h2>Overview</h2>
            <dl className="kv">
              <div>
                <dt>Mode</dt>
                <dd>{data.mode}</dd>
              </div>
              <div>
                <dt>Remote</dt>
                <dd className="mono">{data.remote || "—"}</dd>
              </div>
              <div>
                <dt>PORT_BASE</dt>
                <dd className="mono">{data.port_base}</dd>
              </div>
              <div>
                <dt>Channels</dt>
                <dd>
                  {data.health?.channelsUp ?? data.health?.channels_up}/
                  {data.health?.channelsTotal ?? data.health?.channels_total} up
                </dd>
              </div>
              {isContainer ? (
                <div>
                  <dt>Runtime</dt>
                  <dd>
                    <StatusBadge state={container?.running ? "up" : "down"}>
                      {container?.running
                        ? "container up"
                        : container?.present
                          ? "container stopped"
                          : "docker"}
                    </StatusBadge>
                    {container?.name ? (
                      <span className="mono" style={{ marginLeft: 8, fontSize: 12 }}>
                        {container.name}
                      </span>
                    ) : null}
                    <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                      Docker compose — use Up / Down (no OS service install)
                    </div>
                  </dd>
                </div>
              ) : (
                <div>
                  <dt>OS service</dt>
                  <dd>
                    <StatusBadge state={osBadgeState(osState)}>{osLabel(osState)}</StatusBadge>
                    {osService?.name ? (
                      <span className="mono" style={{ marginLeft: 8, fontSize: 12 }}>
                        {osService.name}
                      </span>
                    ) : null}
                    <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                      {data.mode === "win32"
                        ? "Windows Services (services.msc) — 10 tiers + router"
                        : "systemd system units — 10 tiers + router"}
                    </div>
                    {osService?.detail ? (
                      <div className="muted mono" style={{ fontSize: 11, marginTop: 4 }}>
                        {osService.detail}
                      </div>
                    ) : null}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="section" ref={channelsRef as never}>
            <h2>Channels</h2>
            <ChannelTable
              channels={data.channels || []}
              busy={busy}
              highlightTier={focusTier ? Number(focusTier) : undefined}
              instanceName={name}
              onToggle={(tier, nextUp) => void toggleChannel({ tier }, nextUp)}
            />
          </section>

          <section className="section">
            <h2>
              Smart router{" "}
              <Link
                className="muted"
                style={{ fontSize: 13, fontWeight: 400 }}
                to={`/local/${encodeURIComponent(name)}/channel/router`}
              >
                open
              </Link>
            </h2>
            {data.router ? (
              <dl className="kv">
                <div>
                  <dt>Listen</dt>
                  <dd className="mono">:{data.router.port}</dd>
                </div>
                <div>
                  <dt>State</dt>
                  <dd>
                    <StatusBadge
                      state={data.router.listening ? "up" : "down"}
                      toggle
                      disabled={busy}
                      title={
                        data.router.listening ? "Click to stop router" : "Click to start router"
                      }
                      onClick={() =>
                        void toggleChannel({ router: true }, !data.router?.listening)
                      }
                    >
                      {data.router.listening ? "UP" : "DOWN"}
                    </StatusBadge>
                  </dd>
                </div>
                <div>
                  <dt>Current path</dt>
                  <dd>
                    {data.router.selectionLabel ||
                      data.router.selection_label ||
                      data.router.selection ||
                      "—"}
                  </dd>
                </div>
                <div>
                  <dt>Summary</dt>
                  <dd>{data.router.summary}</dd>
                </div>
              </dl>
            ) : (
              <p className="muted">Router disabled or not reported</p>
            )}
          </section>

          {(probe || probeRows.length > 0) && (
            <section className="section" id="probe-results">
              <h2>
                <Radar size={16} aria-hidden />
                Probe results
                {probe?.summary && (
                  <span className="muted" style={{ fontWeight: 400, marginLeft: 8 }}>
                    {probe.summary.ok}/{probe.summary.total} · {probe.summary.okRate}% ·{" "}
                    {probe.attempts || 3} attempts each
                  </span>
                )}
              </h2>
              <ProbeMatrix rows={probe?.results?.length ? probe.results : probeRows} />
              <ProbeTable rows={probe?.results?.length ? probe.results : probeRows} />
            </section>
          )}

          <LogDialog
            open={logsOpen}
            title={`${name} logs`}
            subtitle={data.path}
            files={logs?.files || []}
            onClose={() => setLogsOpen(false)}
          />
          <ProgressDialog
            open={probeOpen}
            title={`Probe ${name}`}
            subtitle="SOCKS latency / packet loss across listening tiers"
            lines={probeLines}
            pct={probePct}
            etaMs={probeEta}
            elapsedMs={probeElapsed}
            done={probeDone}
            ok={probeOk}
            onClose={() => {
              setProbeOpen(false);
              if (probeRows.length || probe?.results?.length) {
                requestAnimationFrame(() => {
                  document.getElementById("probe-results")?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                });
              }
            }}
            resultSummary={
              probe?.summary
                ? `${probe.summary.ok}/${probe.summary.total} ok · ${probe.summary.okRate}%`
                : probeRows.length
                  ? `${probeRows.filter((r) => r.ok).length}/${probeRows.length} ok`
                  : null
            }
            resultPanel={
              (probe?.results?.length || probeRows.length) > 0 ? (
                <ProbeMatrix rows={probe?.results?.length ? probe.results : probeRows} />
              ) : null
            }
          />

          <ProgressDialog
            open={svcOpen}
            title={svcTitle}
            subtitle={
              data?.mode === "win32"
                ? `${name} · Windows Services (services.msc)`
                : `${name} · systemd services`
            }
            lines={svcLines}
            pct={svcPct}
            etaMs={svcEta}
            elapsedMs={svcElapsed}
            done={svcDone}
            ok={svcOk}
            onClose={() => setSvcOpen(false)}
          />

          <details className="section fold runtime-fold">
            <summary>
              <h2 style={{ display: "inline" }}>Runtime status (parsed)</h2>
            </summary>
            {data.serviceParsed?.dockerRows?.length ? (
              <>
                <h3 className="subh">Container</h3>
                <pre className="log-pre">{data.serviceParsed.dockerRows.join("\n")}</pre>
              </>
            ) : null}
            {data.serviceParsed?.listenLines?.length ? (
              <>
                <h3 className="subh">Host listen sockets</h3>
                <ul className="result-list mono">
                  {data.serviceParsed.listenLines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {!data.serviceParsed?.dockerRows?.length &&
              !data.serviceParsed?.listenLines?.length && (
                <pre className="log-pre">{data.service || "(empty)"}</pre>
              )}
          </details>
        </div>
      )}
    </div>
  );
}
