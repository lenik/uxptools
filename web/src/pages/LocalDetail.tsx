import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Radar,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  api,
  type LocalStatus,
  type LogsResult,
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
import TierDots from "../components/TierDots";

export default function LocalDetailPage() {
  const { name: rawName } = useParams();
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
  const [opMsg, setOpMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const probeOnce = useRef(params.get("probe") === "1");

  async function runProbe() {
    setBusy(true);
    setErr(null);
    setOpMsg(null);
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
        setOpMsg(`Probe: ${summary.error}`);
      } else if (rows.length) {
        const rate = Math.round((okN / rows.length) * 1000) / 10;
        setOpMsg(`Probe: ${okN}/${rows.length} ok (${rate}%)`);
      } else {
        setOpMsg(ok ? "Probe OK" : "Probe finished with failures");
      }
    } catch (e) {
      setProbeDone(true);
      setProbeOk(false);
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  const refresh = useCallback(async () => {
    if (!code) return;
    setErr(null);
    try {
      const d = await api.mon(code);
      setData(d);
    } catch (e) {
      setErr(String(e));
    }
  }, [code]);

  useEffect(() => {
    setProbe(null);
    setLogs(null);
    setOpMsg(null);
    void refresh();
    const t = setInterval(() => void refresh(), 5000);
    return () => clearInterval(t);
  }, [refresh]);

  async function life(action: string) {
    if (!data) return;
    setBusy(true);
    setOpMsg(null);
    setErr(null);
    try {
      if (action === "probe") {
        await runProbe();
        return;
      } else if (action === "logs") {
        const r = (await api.life(data.name, "logs")) as LogsResult;
        setLogs(r);
        setLogsOpen(true);
        setProbe(null);
        setOpMsg(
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
        setOpMsg(
          r.ok || r.code === 0
            ? `${action} OK`
            : `${action} failed (rc=${r.code})\n${r.err || r.out || ""}`,
        );
        await refresh();
      }
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleChannel(opts: { tier?: number; router?: boolean }, nextUp: boolean) {
    if (!data) return;
    const action = nextUp ? "up" : "down";
    const label = opts.router ? "router" : `tier ${opts.tier}`;
    setBusy(true);
    setOpMsg(null);
    setErr(null);
    try {
      const r = await api.lifeChannel(data.name, action, opts);
      setOpMsg(
        r.ok || r.code === 0
          ? `${label} ${action} OK`
          : `${label} ${action} failed\n${r.err || r.out || ""}`,
      );
      await refresh();
    } catch (e) {
      setErr(String(e));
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

      {!data ? (
        <p className="muted">Loading report…</p>
      ) : (
        <div className="panel detail">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div>
              <StatusBadge state={ok ? "up" : "down"}>
                {ok ? (complete ? "HEALTHY" : "UP") : "DOWN"}
              </StatusBadge>
              <div style={{ marginTop: 10 }}>
                <TierDots channels={data.channels || []} router={data.router} />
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
            </dl>
          </section>

          <section className="section">
            <h2>Channels</h2>
            <ChannelTable
              channels={data.channels || []}
              busy={busy}
              onToggle={(tier, nextUp) => void toggleChannel({ tier }, nextUp)}
            />
          </section>

          <section className="section">
            <h2>Smart router</h2>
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
