import {
  Activity,
  AlertCircle,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Radar,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type LocalStatus, type LocalSummary } from "../api/client";
import SortableTable, { type Column } from "../components/SortableTable";
import StatusBadge from "../components/StatusBadge";
import TierDots, { type TierMenuTarget } from "../components/TierDots";
import ViewToggle, { type ViewMode } from "../components/ViewToggle";
import { useLocale } from "../i18n/LocaleContext";

const VIEW_KEY = "uxp.view.monitor";

function parseSocksPort(server?: string | null): number | null {
  if (!server) return null;
  const m =
    /(?:socks[45]?=)?(?:https?:\/\/)?(?:127\.0\.0\.1|localhost):(\d+)/i.exec(server) ||
    /:(\d+)\s*$/.exec(server);
  return m ? Number(m[1]) : null;
}

function stubFromSummary(s: LocalSummary): LocalStatus {
  return {
    name: s.name,
    path: "",
    mode: "",
    remote: s.remote || undefined,
    remote_ip: s.ip ?? null,
    target: s.target ?? s.remote ?? null,
    port_base: s.port_base || undefined,
    channels: [],
    health: {
      ok: false,
      complete: false,
      headline: "Loading…",
    },
  };
}

function orderByNames(rows: LocalStatus[], names: string[]): LocalStatus[] {
  const by = new Map(rows.map((r) => [r.name, r]));
  return names.map((n) => by.get(n)).filter(Boolean) as LocalStatus[];
}

export default function MonitorPage() {
  const { t } = useLocale();
  const [rows, setRows] = useState<LocalStatus[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sysProxyPort, setSysProxyPort] = useState<number | null>(null);
  const [defaultNodePort, setDefaultNodePort] = useState<number | null>(null);
  const namesRef = useRef<string[]>([]);
  const [view, setView] = useState<ViewMode>(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as ViewMode) || "cards";
    } catch {
      return "cards";
    }
  });
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    setErr(null);
    setRefreshing(true);
    try {
      const inst = await api.instances();
      const summaries = Array.isArray(inst.local) ? inst.local : [];
      const names = summaries.map((s) => s.name);
      namesRef.current = names;

      setRows((prev) => {
        const by = new Map(prev.map((r) => [r.name, r]));
        return names.map((n) => {
          const existing = by.get(n);
          if (existing) return existing;
          const sum = summaries.find((s) => s.name === n);
          return sum ? stubFromSummary(sum) : stubFromSummary({ name: n });
        });
      });
      setLoading(false);

      await Promise.all(
        names.map(async (name) => {
          try {
            const data = await api.mon(name);
            setRows((prev) => {
              const next = prev.filter((r) => r.name !== name).concat(data);
              return orderByNames(next, namesRef.current);
            });
          } catch (e) {
            setRows((prev) => {
              const next = prev.map((r) =>
                r.name === name
                  ? {
                      ...r,
                      health: {
                        ok: false,
                        complete: false,
                        headline: String(e),
                      },
                    }
                  : r,
              );
              return orderByNames(next, namesRef.current);
            });
          }
        }),
      );
    } catch (e) {
      setErr(String(e));
      setLoading(false);
    } finally {
      setRefreshing(false);
    }
  }, []);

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
    let cancelled = false;
    let inFlight = false;
    const tick = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        await refresh();
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const tmr = setInterval(() => void tick(), 5000);
    return () => {
      cancelled = true;
      clearInterval(tmr);
    };
  }, [refresh]);

  function openTier(name: string, target: TierMenuTarget) {
    const id = target.kind === "router" ? "router" : String(target.tier);
    navigate(`/local/${encodeURIComponent(name)}/channel/${id}`);
  }

  async function setDefault(name: string, target: TierMenuTarget) {
    if (!target.port) {
      setErr("No local port for this tier");
      return;
    }
    setBusy(true);
    setErr(null);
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
        setErr(r.error || "set default failed");
        return;
      }
      setDefaultNodePort(target.port);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  function changeView(v: ViewMode) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  }

  async function life(name: string, action: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setErr(null);
    try {
      await api.life(name, action);
      await refresh();
    } catch (error) {
      setErr(String(error));
    } finally {
      setBusy(false);
    }
  }

  const cols: Column<LocalStatus>[] = [
    {
      id: "name",
      header: t("monitor.col.name"),
      sortValue: (r) => r.name,
      cell: (r) => (
        <Link className="mono" to={`/local/${encodeURIComponent(r.name)}`}>
          {r.name}
        </Link>
      ),
    },
    {
      id: "target",
      header: t("monitor.col.target"),
      sortValue: (r) => r.remote || r.remote_ip || r.target || "",
      cell: (r) => <span className="mono">{r.remote || r.remote_ip || r.target || "—"}</span>,
    },
    {
      id: "status",
      header: t("monitor.col.status"),
      sortValue: (r) => (r.health?.ok ? 1 : 0),
      cell: (r) => {
        const ok = !!r.health?.ok;
        return (
          <StatusBadge state={ok ? "up" : "down"}>
            {ok ? (r.health?.complete ? t("common.healthy") : t("common.statusUp")) : t("common.statusDown")}
          </StatusBadge>
        );
      },
    },
    {
      id: "headline",
      header: t("monitor.col.headline"),
      sortValue: (r) => r.health?.headline || "",
      cell: (r) => r.health?.headline || "—",
    },
    {
      id: "actions",
      header: t("monitor.col.actions"),
      cell: (r) => {
        const ok = !!r.health?.ok;
        return (
          <div className="card-actions inline">
            <button
              className={`btn tiny ${ok ? "" : "primary"}`}
              disabled={busy || ok}
              onClick={(e) => void life(r.name, "up", e)}
            >
              <Play size={12} aria-hidden />
              {t("common.up")}
            </button>
            <button className="btn tiny" disabled={busy} onClick={(e) => void life(r.name, "down", e)}>
              <Power size={12} aria-hidden />
              {t("common.down")}
            </button>
            <button
              className="btn tiny"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                navigate(`/local/${encodeURIComponent(r.name)}?probe=1`);
              }}
            >
              <Radar size={12} aria-hidden />
              {t("common.probe")}
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            <Activity size={26} aria-hidden />
            {t("monitor.title")}
          </h1>
          <p>{t("monitor.sub")}</p>
        </div>
        <div className="toolbar">
          <ViewToggle value={view} onChange={changeView} />
          <button className="btn" onClick={() => void refresh()} disabled={busy || refreshing}>
            <RefreshCw size={14} aria-hidden className={refreshing ? "spin" : undefined} />
            {t("common.refreshAll")}
          </button>
        </div>
      </div>

      {err && (
        <div className="err">
          <AlertCircle size={16} aria-hidden />
          {err}
        </div>
      )}

      {loading && !rows.length && !err && (
        <p className="muted">Loading local instances…</p>
      )}
      {!loading && !rows.length && !err && (
        <p className="muted">No local instances under the configured root.</p>
      )}

      {view === "table" ? (
        <SortableTable
          columns={cols}
          rows={rows}
          rowKey={(r) => r.name}
          defaultSort="name"
        />
      ) : (
        <div className="grid">
          {rows.map((r) => {
            const ok = !!r.health?.ok;
            const target = r.remote || r.remote_ip || r.target || "—";
            return (
              <Link
                key={r.name}
                to={`/local/${encodeURIComponent(r.name)}`}
                className="card card-select"
              >
                <div className="card-top">
                  <h3 className="mono">{r.name}</h3>
                  <StatusBadge state={ok ? "up" : "down"}>
                    {ok
                      ? r.health?.complete
                        ? t("common.healthy")
                        : t("common.statusUp")
                      : t("common.statusDown")}
                  </StatusBadge>
                </div>
                <div className="meta mono" style={{ fontSize: 12 }}>
                  {target}
                </div>
                <div className="meta">{r.health?.headline}</div>
                <div onClick={(e) => e.preventDefault()} onContextMenu={(e) => e.stopPropagation()}>
                  <TierDots
                    channels={r.channels || []}
                    router={r.router}
                    systemProxyPort={sysProxyPort}
                    defaultNodePort={defaultNodePort}
                    onOpen={(tgt) => openTier(r.name, tgt)}
                    onSetDefault={(tgt) => void setDefault(r.name, tgt)}
                  />
                </div>
                <div className="card-actions" onClick={(e) => e.preventDefault()}>
                  <button
                    className={`btn tiny ${ok ? "" : "primary"}`}
                    disabled={busy || ok}
                    onClick={(e) => void life(r.name, "up", e)}
                  >
                    <Play size={12} aria-hidden />
                    {t("common.up")}
                  </button>
                  <button
                    className="btn tiny"
                    disabled={busy}
                    onClick={(e) => void life(r.name, "down", e)}
                  >
                    <Power size={12} aria-hidden />
                    {t("common.down")}
                  </button>
                  <button
                    className="btn tiny"
                    disabled={busy}
                    onClick={(e) => void life(r.name, "restart", e)}
                  >
                    <RotateCcw size={12} aria-hidden />
                    {t("common.restart")}
                  </button>
                  <button
                    className="btn tiny"
                    disabled={busy}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      navigate(`/local/${encodeURIComponent(r.name)}?probe=1`);
                    }}
                  >
                    <Radar size={12} aria-hidden />
                    {t("common.probe")}
                  </button>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
