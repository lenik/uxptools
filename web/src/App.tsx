import { Activity, Box, Cable, Server, Stethoscope } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api, type KnownRemote, type LocalSummary } from "./api/client";
import ThemeSwitcher from "./components/ThemeSwitcher";
import DiagnosePage from "./pages/Diagnose";
import LocalDetailPage from "./pages/LocalDetail";
import MonitorPage from "./pages/Monitor";
import PortsPage from "./pages/Ports";
import "./styles/app.css";

function localSubtitle(l: LocalSummary): string | null {
  // Prefer REMOTE name; fall back to REMOTE_IP
  return l.remote || l.ip || l.target || null;
}

export default function App() {
  const [locals, setLocals] = useState<LocalSummary[]>([]);
  const [remotes, setRemotes] = useState<KnownRemote[]>([]);

  useEffect(() => {
    void api.instances().then((i) => {
      setLocals(Array.isArray(i.local) ? i.local : []);
      setRemotes(Array.isArray(i.remotes) ? i.remotes : []);
    });
  }, []);

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <span className="brand-mark" />
          <div>
            <div className="brand-name">uxp</div>
            <div className="brand-sub">operations canvas</div>
          </div>
        </div>
        <nav>
          <div className="nav-section">
            <NavLink to="/ports" className={({ isActive }) => (isActive ? "active" : "")}>
              <Cable size={16} aria-hidden />
              Ports
            </NavLink>
            <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
              <Activity size={16} aria-hidden />
              Monitor
            </NavLink>
            <div className="nav-list">
              {locals.map((l) => {
                const name = typeof l === "string" ? l : l.name;
                const sub = typeof l === "string" ? null : localSubtitle(l);
                return (
                  <NavLink
                    key={name}
                    to={`/local/${encodeURIComponent(name)}`}
                    className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                    title={sub ? `${name} → ${sub}` : name}
                  >
                    <span className="nav-row">
                      <Box size={14} className="nav-icon" aria-hidden />
                      <span className="nav-text">
                        <span className="nav-name">{name}</span>
                        {sub && <span className="nav-target">{sub}</span>}
                      </span>
                    </span>
                  </NavLink>
                );
              })}
              {!locals.length && <div className="nav-empty">no uxplocal</div>}
            </div>
          </div>
          <div className="nav-section">
            <NavLink to="/diag" end className={({ isActive }) => (isActive ? "active" : "")}>
              <Stethoscope size={16} aria-hidden />
              Diagnose
            </NavLink>
            <div className="nav-list">
              {remotes.map((r) => {
                // Title = REMOTE name; small line = IP only when name ≠ IP
                const title = r.host || r.ip || "?";
                const sub = r.ip && r.ip !== r.host ? r.ip : null;
                return (
                  <NavLink
                    key={r.host}
                    to={`/diag/${encodeURIComponent(r.host)}`}
                    className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                    title={sub ? `${title} (${sub})` : title}
                  >
                    <span className="nav-row">
                      <Server size={14} className="nav-icon" aria-hidden />
                      <span className="nav-text">
                        <span className="nav-name">{title}</span>
                        {sub && <span className="nav-target">{sub}</span>}
                      </span>
                    </span>
                  </NavLink>
                );
              })}
              {!remotes.length && <div className="nav-empty">no remotes in instance dirs</div>}
            </div>
          </div>
        </nav>
        <div className="rail-foot mono">web :4499 · api :2499</div>
      </aside>
      <div className="main-col">
        <header className="topbar">
          <div className="topbar-spacer" />
          <ThemeSwitcher />
        </header>
        <main className="stage">
          <Routes>
            <Route path="/" element={<MonitorPage />} />
            <Route path="/ports" element={<PortsPage />} />
            <Route path="/local/:name" element={<LocalDetailPage />} />
            <Route path="/diag" element={<DiagnosePage />} />
            <Route path="/diag/:host" element={<DiagnosePage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
