import {
  Activity,
  Play,
  Power,
  Radar,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  api,
  type Channel,
  type LocalStatus,
  type ProbeResult,
  type ProbeRow,
} from "../api/client";
import OpBar from "../components/OpBar";
import ProgressDialog, { type ProgressLine } from "../components/ProgressDialog";
import ProbeMatrix from "../components/ProbeMatrix";
import ProbeTable from "../components/ProbeTable";
import StatusBadge from "../components/StatusBadge";

function isRouterId(id: string): boolean {
  return id.toLowerCase() === "router" || id.toLowerCase() === "r";
}

export default function ChannelPage() {
  const { name: rawName, tierOrRouter: rawId } = useParams();
  const name = decodeURIComponent(rawName || "");
  const code = name.replace(/^uxplocal\./, "");
  const id = decodeURIComponent(rawId || "");
  const routerMode = isRouterId(id);
  const tier = routerMode ? null : Number(id);

  const [data, setData] = useState<LocalStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [probeRows, setProbeRows] = useState<ProbeRow[]>([]);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probeOpen, setProbeOpen] = useState(false);
  const [probeLines, setProbeLines] = useState<ProgressLine[]>([]);
  const [probePct, setProbePct] = useState(0);
  const [probeEta, setProbeEta] = useState<number | null>(null);
  const [probeElapsed, setProbeElapsed] = useState(0);
  const [probeDone, setProbeDone] = useState(false);
  const [probeOk, setProbeOk] = useState<boolean | null>(null);
  const [defaultNodePort, setDefaultNodePort] = useState<number | null>(null);
  const titleRef = useRef<string>("");

  const channel: Channel | null = useMemo(() => {
    if (!data || routerMode || tier == null || Number.isNaN(tier)) return null;
    return data.channels?.find((c) => c.tier === tier) || null;
  }, [data, routerMode, tier]);

  const router = data?.router;
  const listening = routerMode ? !!router?.listening : !!channel?.listening;
  const port = routerMode ? router?.port : channel?.port;
  const title = routerMode
    ? "Router"
    : `Tier ${tier}${channel?.label ? ` · ${channel.label}` : ""}`;
  titleRef.current = title;

  const filteredProbe = useMemo(() => {
    const rows = probe?.results?.length ? probe.results : probeRows;
    if (routerMode) {
      return rows.filter((r) => r.kind === "router" || (!r.tier && r.port === port));
    }
    return rows.filter((r) => r.tier === tier || (tier != null && r.port === channel?.port));
  }, [probe, probeRows, routerMode, tier, port, channel?.port]);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!code) return;
      try {
        await api.monStream(
          code,
          {
            onMeta: (d) => {
              setData((prev) => ({
                ...d,
                channels: prev?.name === d.name ? prev.channels || [] : [],
                router: prev?.name === d.name ? prev.router : d.router,
              }));
            },
            onChannel: ({ channel: ch, health }) => {
              setData((prev) => {
                if (!prev) {
                  return {
                    name,
                    path: "",
                    mode: "",
                    channels: [ch],
                    health,
                  };
                }
                const others = (prev.channels || []).filter((c) => c.tier !== ch.tier);
                return {
                  ...prev,
                  channels: [...others, ch].sort((a, b) => a.tier - b.tier),
                  health: health || prev.health,
                };
              });
            },
            onRouter: ({ router: r }) => {
              setData((prev) => (prev ? { ...prev, router: r } : prev));
            },
            onDone: (d) => setData(d),
            onError: (e) => setErr(e),
          },
          { signal },
        );
        setErr(null);
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
        setErr(String(e));
      }
    },
    [code, name],
  );

  useEffect(() => {
    let cancelled = false;
    let abort: AbortController | null = null;
    let inFlight = false;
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

  useEffect(() => {
    void api
      .getSettings()
      .then((s) => {
        const p = s.default_node?.port;
        setDefaultNodePort(typeof p === "number" ? p : null);
      })
      .catch(() => setDefaultNodePort(null));
  }, []);

  async function toggle(nextUp: boolean) {
    if (!name) return;
    const action = nextUp ? "up" : "down";
    setBusy(true);
    setErr(null);
    try {
      const body = routerMode ? { router: true } : { tier: tier! };
      const r = await api.lifeChannel(name, action, body);
      if (!(r.ok || r.code === 0)) {
        setErr(`${title} ${action} failed\n${r.err || r.out || ""}`);
      }
      await refresh();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runProbe() {
    setBusy(true);
    setErr(null);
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
      if (!ok && !box.rows.length && !box.summary) {
        setErr("Probe finished with failures");
      }
    } catch (e) {
      setProbeDone(true);
      setProbeOk(false);
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function setDefault() {
    if (!port || !name) {
      setErr("No local port for this channel");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const r = await api.setDefaultNode({
        instance: name,
        kind: routerMode ? "router" : "tier",
        tier: routerMode ? null : tier,
        port,
        host: "127.0.0.1",
        label: routerMode ? "router" : channel?.label,
      });
      if (r.ok === false) {
        setErr(r.error || "set default failed");
        return;
      }
      setDefaultNodePort(port);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!name || (!routerMode && (tier == null || Number.isNaN(tier)))) {
    return <div className="err">Invalid channel route</div>;
  }

  const isDefault = defaultNodePort != null && port != null && port === defaultNodePort;
  const lat = channel?.latencyMs ?? channel?.latency_ms;
  const tech = channel?.tech || channel?.label || (routerMode ? "HTTP CONNECT → SOCKS" : "—");

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="crumb">
            <Link to="/">Monitor</Link>
            <span aria-hidden> / </span>
            <Link to={`/local/${encodeURIComponent(name)}`}>{name}</Link>
            <span aria-hidden> / </span>
            <span className="mono">{routerMode ? "router" : `channel ${tier}`}</span>
          </p>
          <h1>
            <Activity size={26} aria-hidden />
            {title}
          </h1>
          <p className="muted">
            {data?.path ? <span className="mono">{data.path}</span> : "Loading…"}
            {isDefault ? " · default node" : ""}
          </p>
        </div>
        <div className="toolbar">
          <button className="btn" onClick={() => void refresh()} disabled={busy}>
            <RefreshCw size={14} aria-hidden />
            Refresh
          </button>
        </div>
      </div>

      {err && (
        <div className="notice-banner err" role="alert">
          <pre className="notice-text">{err}</pre>
        </div>
      )}

      <div className="panel detail">
        <div className="page-head" style={{ marginBottom: 12 }}>
          <div>
            <StatusBadge state={listening ? "up" : "down"}>
              {listening ? "UP" : "DOWN"}
            </StatusBadge>
          </div>
          <OpBar
            busy={busy}
            actions={[
              {
                id: "up",
                label: "Start",
                primary: !listening,
                disabled: listening,
                icon: Play,
                onClick: () => void toggle(true),
              },
              {
                id: "down",
                label: "Stop",
                danger: true,
                disabled: !listening,
                icon: Power,
                onClick: () => void toggle(false),
              },
              {
                id: "test",
                label: "Test",
                icon: Radar,
                onClick: () => void runProbe(),
              },
              {
                id: "default",
                label: isDefault ? "Default ✓" : "Set as default",
                disabled: !port,
                onClick: () => void setDefault(),
              },
            ]}
          />
        </div>

        <section className="section">
          <h2>Status</h2>
          <dl className="kv">
            <div>
              <dt>Tech</dt>
              <dd className="mono">{tech}</dd>
            </div>
            <div>
              <dt>Local port</dt>
              <dd className="mono">{port != null ? `:${port}` : "—"}</dd>
            </div>
            {!routerMode && (
              <div>
                <dt>Remote</dt>
                <dd className="mono">
                  :{channel?.remotePort ?? channel?.remote_port ?? "—"}
                </dd>
              </div>
            )}
            <div>
              <dt>Process</dt>
              <dd className="mono">
                {routerMode
                  ? "proxy-router"
                  : channel?.process
                    ? `${channel.process} pid=${channel.pid ?? "?"}`
                    : "—"}
              </dd>
            </div>
            <div>
              <dt>Reqs</dt>
              <dd className="mono">{channel?.connections ?? (routerMode ? "—" : 0)}</dd>
            </div>
            <div>
              <dt>RX / TX</dt>
              <dd className="mono">
                {routerMode
                  ? "—"
                  : `${channel?.rx_human || channel?.rxHuman || "—"} / ${
                      channel?.tx_human || channel?.txHuman || "—"
                    }`}
              </dd>
            </div>
            <div>
              <dt>Latency</dt>
              <dd className="mono">{lat != null ? `${Number(lat).toFixed(3)} ms` : "—"}</dd>
            </div>
            {(channel?.summary || router?.summary) && (
              <div>
                <dt>Summary</dt>
                <dd>{channel?.summary || router?.summary}</dd>
              </div>
            )}
            {routerMode && (
              <div>
                <dt>Selection</dt>
                <dd>
                  {router?.selectionLabel ||
                    router?.selection_label ||
                    router?.selection ||
                    "—"}
                </dd>
              </div>
            )}
          </dl>
        </section>

        {(filteredProbe.length > 0 || probeOpen) && (
          <section className="section" id="probe-results">
            <h2>
              <Radar size={16} aria-hidden />
              Realtime tests
              {filteredProbe.length > 0 && (
                <span className="muted" style={{ fontWeight: 400, marginLeft: 8 }}>
                  {filteredProbe.filter((r) => r.ok).length}/{filteredProbe.length} ok for this
                  channel
                </span>
              )}
            </h2>
            {filteredProbe.length > 0 ? (
              <>
                <ProbeMatrix rows={filteredProbe} />
                <ProbeTable rows={filteredProbe} />
              </>
            ) : (
              <p className="muted">Run Test to probe targets through this channel.</p>
            )}
          </section>
        )}
      </div>

      <ProgressDialog
        open={probeOpen}
        title={`Test ${title}`}
        subtitle="SOCKS latency / packet loss (showing this channel)"
        lines={probeLines}
        pct={probePct}
        etaMs={probeEta}
        elapsedMs={probeElapsed}
        done={probeDone}
        ok={probeOk}
        onClose={() => setProbeOpen(false)}
        resultSummary={
          filteredProbe.length
            ? `${filteredProbe.filter((r) => r.ok).length}/${filteredProbe.length} ok`
            : undefined
        }
        resultPanel={
          filteredProbe.length > 0 ? <ProbeMatrix rows={filteredProbe} /> : undefined
        }
      />
    </div>
  );
}
