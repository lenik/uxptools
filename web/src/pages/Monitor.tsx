import {
  Activity,
  AlertCircle,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Radar,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type LocalStatus } from "../api/client";
import SortableTable, { type Column } from "../components/SortableTable";
import StatusBadge from "../components/StatusBadge";
import TierDots from "../components/TierDots";
import ViewToggle, { type ViewMode } from "../components/ViewToggle";
import { useLocale } from "../i18n/LocaleContext";

const VIEW_KEY = "uxp.view.monitor";

export default function MonitorPage() {
  const { t } = useLocale();
  const [rows, setRows] = useState<LocalStatus[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    try {
      const data = await api.monAll();
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setErr(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const tmr = setInterval(() => void refresh(), 5000);
    return () => clearInterval(tmr);
  }, [refresh]);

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
          <button className="btn" onClick={() => void refresh()} disabled={busy}>
            <RefreshCw size={14} aria-hidden />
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
                <TierDots channels={r.channels || []} router={r.router} />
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
