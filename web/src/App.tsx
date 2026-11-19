import { Activity, Box, Cable, ChevronDown, Info, Server, Stethoscope } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, type KnownRemote, type LocalSummary } from "./api/client";
import LocaleSwitcher from "./components/LocaleSwitcher";
import ThemeSwitcher from "./components/ThemeSwitcher";
import { useLocale } from "./i18n/LocaleContext";
import AboutPage from "./pages/About";
import DiagnosePage from "./pages/Diagnose";
import LocalDetailPage from "./pages/LocalDetail";
import MonitorPage from "./pages/Monitor";
import PortsPage from "./pages/Ports";
import "./styles/app.css";

function localSubtitle(l: LocalSummary): string | null {
  return l.remote || l.ip || l.target || null;
}

export default function App() {
  const { t } = useLocale();
  const loc = useLocation();
  const [locals, setLocals] = useState<LocalSummary[]>([]);
  const [remotes, setRemotes] = useState<KnownRemote[]>([]);
  const [monitorOpen, setMonitorOpen] = useState(() => loc.pathname === "/" || loc.pathname.startsWith("/local/"));
  const [diagOpen, setDiagOpen] = useState(() => loc.pathname.startsWith("/diag"));

  useEffect(() => {
    void api.instances().then((i) => {
      setLocals(Array.isArray(i.local) ? i.local : []);
      setRemotes(Array.isArray(i.remotes) ? i.remotes : []);
    });
  }, []);

  // Auto-expand section when navigating into it; do not auto-collapse the other.
  useEffect(() => {
    if (loc.pathname === "/" || loc.pathname.startsWith("/local/")) setMonitorOpen(true);
    if (loc.pathname.startsWith("/diag")) setDiagOpen(true);
  }, [loc.pathname]);

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <span className="brand-mark" />
          <div>
            <div className="brand-name">uxp</div>
            <div className="brand-sub">{t("brand.sub")}</div>
          </div>
        </div>
        <nav className="rail-nav">
          <div className="nav-section">
            <NavLink to="/ports" className={({ isActive }) => (isActive ? "active" : "")}>
              <Cable size={16} aria-hidden />
              {t("nav.ports")}
            </NavLink>
          </div>

          <div className="nav-section">
            <div className="nav-row-head">
              <NavLink
                to="/"
                end
                className={({ isActive }) => `nav-main ${isActive || loc.pathname.startsWith("/local/") ? "active" : ""}`}
                onClick={() => setMonitorOpen(true)}
              >
                <Activity size={16} aria-hidden />
                {t("nav.monitor")}
              </NavLink>
              <button
                type="button"
                className={`nav-chevron ${monitorOpen ? "open" : ""}`}
                aria-expanded={monitorOpen}
                aria-label="Toggle locals"
                onClick={() => setMonitorOpen((v) => !v)}
              >
                <ChevronDown size={14} aria-hidden />
              </button>
            </div>
            {monitorOpen && (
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
                {!locals.length && <div className="nav-empty">{t("nav.noLocal")}</div>}
              </div>
            )}
          </div>

          <div className="nav-section">
            <div className="nav-row-head">
              <NavLink
                to="/diag"
                end
                className={({ isActive }) =>
                  `nav-main ${isActive || loc.pathname.startsWith("/diag/") ? "active" : ""}`
                }
                onClick={() => setDiagOpen(true)}
              >
                <Stethoscope size={16} aria-hidden />
                {t("nav.diagnose")}
              </NavLink>
              <button
                type="button"
                className={`nav-chevron ${diagOpen ? "open" : ""}`}
                aria-expanded={diagOpen}
                aria-label="Toggle servers"
                onClick={() => setDiagOpen((v) => !v)}
              >
                <ChevronDown size={14} aria-hidden />
              </button>
            </div>
            {diagOpen && (
              <div className="nav-list">
                {remotes.map((r) => {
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
                {!remotes.length && <div className="nav-empty">{t("nav.noRemote")}</div>}
              </div>
            )}
          </div>

          <div className="nav-section">
            <NavLink to="/about" className={({ isActive }) => (isActive ? "active" : "")}>
              <Info size={16} aria-hidden />
              {t("nav.about")}
            </NavLink>
          </div>
        </nav>
        <div className="rail-foot">
          <div className="rail-tools">
            <LocaleSwitcher />
            <ThemeSwitcher />
          </div>
          <div className="mono rail-ports">web :4499 · api :2499</div>
        </div>
      </aside>
      <div className="main-col">
        <main className="stage">
          <Routes>
            <Route path="/" element={<MonitorPage />} />
            <Route path="/ports" element={<PortsPage />} />
            <Route path="/local/:name" element={<LocalDetailPage />} />
            <Route path="/diag" element={<DiagnosePage />} />
            <Route path="/diag/:host" element={<DiagnosePage />} />
            <Route path="/about" element={<AboutPage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
