import { Activity, Box, Cable, Info, Server, Settings, Stethoscope, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, type KnownRemote, type LocalSummary } from "./api/client";
import BrandMark from "./components/BrandMark";
import LocaleSwitcher from "./components/LocaleSwitcher";
import ThemeSwitcher from "./components/ThemeSwitcher";
import { useLocale } from "./i18n/LocaleContext";
import AboutPage from "./pages/About";
import ChannelPage from "./pages/Channel";
import DiagnosePage from "./pages/Diagnose";
import LocalDetailPage from "./pages/LocalDetail";
import MonitorPage from "./pages/Monitor";
import PortsPage from "./pages/Ports";
import SettingsPage from "./pages/Settings";
import ToolsPage from "./pages/Tools";
import "./styles/app.css";

function localSubtitle(l: LocalSummary): string | null {
  return l.remote || l.ip || l.target || null;
}

export default function App() {
  const { t } = useLocale();
  const loc = useLocation();
  const [locals, setLocals] = useState<LocalSummary[]>([]);
  const [remotes, setRemotes] = useState<KnownRemote[]>([]);

  const monitorOpen = loc.pathname === "/" || loc.pathname.startsWith("/local/");
  const diagOpen = loc.pathname.startsWith("/diag");

  useEffect(() => {
    void api
      .instances()
      .then((i) => {
        setLocals(Array.isArray(i.local) ? i.local : []);
        setRemotes(Array.isArray(i.remotes) ? i.remotes : []);
      })
      .catch(() => {
        setLocals([]);
        setRemotes([]);
      });
  }, []);

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <BrandMark />
          <div>
            <div className="brand-name">uxp</div>
            <div className="brand-sub">{t("brand.sub")}</div>
          </div>
        </div>
        <nav className="rail-nav">
          <div className="nav-section">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `nav-main ${isActive || loc.pathname.startsWith("/local/") ? "active" : ""}`
              }
            >
              <Activity size={16} aria-hidden />
              {t("nav.monitor")}
            </NavLink>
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
            <NavLink
              to="/diag"
              end
              className={({ isActive }) =>
                `nav-main ${isActive || loc.pathname.startsWith("/diag/") ? "active" : ""}`
              }
            >
              <Stethoscope size={16} aria-hidden />
              {t("nav.diagnose")}
            </NavLink>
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
            <NavLink to="/ports" className={({ isActive }) => (isActive ? "active" : "")}>
              <Cable size={16} aria-hidden />
              {t("nav.ports")}
            </NavLink>
          </div>

          <div className="nav-section">
            <NavLink to="/tools" className={({ isActive }) => (isActive ? "active" : "")}>
              <Wrench size={16} aria-hidden />
              {t("nav.tools")}
            </NavLink>
          </div>

          <div className="nav-section">
            <NavLink to="/settings" className={({ isActive }) => (isActive ? "active" : "")}>
              <Settings size={16} aria-hidden />
              {t("nav.settings")}
            </NavLink>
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
        </div>
      </aside>
      <div className="main-col">
        <main className="stage">
          <Routes>
            <Route path="/" element={<MonitorPage />} />
            <Route path="/ports" element={<PortsPage />} />
            <Route path="/tools" element={<ToolsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/local/:name" element={<LocalDetailPage />} />
            <Route path="/local/:name/channel/:tierOrRouter" element={<ChannelPage />} />
            <Route path="/diag" element={<DiagnosePage />} />
            <Route path="/diag/:host" element={<DiagnosePage />} />
            <Route path="/about" element={<AboutPage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
