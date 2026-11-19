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
import StatusBadge from "../components/StatusBadge";
import TierDots from "../components/TierDots";

export default function MonitorPage() {
  const [rows, setRows] = useState<LocalStatus[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    const t = setInterval(() => void refresh(), 5000);
    return () => clearInterval(t);
  }, [refresh]);

  async function life(name: string, action: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setErr(null);
    try {
      if (action === "probe") {
        navigate(`/local/${encodeURIComponent(name)}`);
        // kick probe on detail? user opens detail then probes — just navigate
        return;
      }
      await api.life(name, action);
      await refresh();
    } catch (err) {
      setErr(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            <Activity size={26} aria-hidden />
            Monitor
          </h1>
          <p>Local instances — open one for full report / probe / logs</p>
        </div>
        <div className="toolbar">
          <button className="btn" onClick={() => void refresh()} disabled={busy}>
            <RefreshCw size={14} aria-hidden />
            Refresh all
          </button>
        </div>
      </div>

      {err && (
        <div className="err">
          <AlertCircle size={16} aria-hidden />
          {err}
        </div>
      )}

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
                  {ok ? (r.health?.complete ? "HEALTHY" : "UP") : "DOWN"}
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
                  Up
                </button>
                <button
                  className="btn tiny"
                  disabled={busy}
                  onClick={(e) => void life(r.name, "down", e)}
                >
                  <Power size={12} aria-hidden />
                  Down
                </button>
                <button
                  className="btn tiny"
                  disabled={busy}
                  onClick={(e) => void life(r.name, "restart", e)}
                >
                  <RotateCcw size={12} aria-hidden />
                  Restart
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
                  Probe
                </button>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
