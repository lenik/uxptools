import { CheckSquare, RefreshCw, Save, Wrench } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  type KnownRemote,
  type LocalSummary,
  type OmegaPatchResult,
  type OmegaPreview,
} from "../api/client";
import OpBar from "../components/OpBar";
import { useLocale } from "../i18n/LocaleContext";

const TIER_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const DEFAULT_PATH = "/tmp/OmegaOptions.bak";

function pickPortBase(remote: KnownRemote | undefined, locals: LocalSummary[]): string {
  if (!remote) return "";
  for (const s of remote.sources || []) {
    if (s.port_base) return String(s.port_base);
  }
  for (const l of locals) {
    const name = typeof l === "string" ? l : l.name;
    const r = typeof l === "string" ? null : l.remote || l.target;
    if (r === remote.host && l.port_base) return String(l.port_base);
    if (name && remote.sources?.some((s) => s.instance === name) && l.port_base) {
      return String(l.port_base);
    }
  }
  return "";
}

function pickLocalName(remote: KnownRemote | undefined): string | null {
  if (!remote?.sources?.length) return null;
  const local = remote.sources.find((s) => s.role === "local") || remote.sources[0];
  return local?.instance || null;
}

export default function ToolsPage() {
  const { t } = useLocale();
  const [path, setPath] = useState(DEFAULT_PATH);
  const [pathDraft, setPathDraft] = useState(DEFAULT_PATH);
  const [remotes, setRemotes] = useState<KnownRemote[]>([]);
  const [locals, setLocals] = useState<LocalSummary[]>([]);
  const [remoteHost, setRemoteHost] = useState("");
  const [portBase, setPortBase] = useState("");
  const [tiers, setTiers] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(TIER_IDS.map((n) => [n, true])),
  );
  const [router, setRouter] = useState(true);
  const [preview, setPreview] = useState<OmegaPreview | null>(null);
  const [last, setLast] = useState<OmegaPatchResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedRemote = useMemo(
    () => remotes.find((r) => r.host === remoteHost),
    [remotes, remoteHost],
  );
  const localName = pickLocalName(selectedRemote);

  useEffect(() => {
    void api.instances().then((i) => {
      const rs = Array.isArray(i.remotes) ? i.remotes : [];
      const ls = Array.isArray(i.local) ? i.local : [];
      setRemotes(rs);
      setLocals(ls);
      if (!remoteHost && rs[0]?.host) {
        setRemoteHost(rs[0].host);
        setPortBase(pickPortBase(rs[0], ls));
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedRemote) return;
    const pb = pickPortBase(selectedRemote, locals);
    if (pb) setPortBase(pb);
  }, [selectedRemote, locals]);

  const selectedTiers = TIER_IDS.filter((n) => tiers[n]);

  const planned = useMemo(() => {
    if (!remoteHost || !portBase) return [];
    const pb = Number(portBase);
    if (!Number.isFinite(pb)) return [];
    const rows: Array<{ name: string; port: number; kind: string }> = selectedTiers.map((n) => ({
      name: `${remoteHost}-Tier${n}`,
      port: pb * 10 + n,
      kind: `tier${n}`,
    }));
    if (router) {
      rows.push({ name: remoteHost, port: pb * 10, kind: "router" });
    }
    return rows;
  }, [remoteHost, portBase, selectedTiers, router]);

  const refreshPreview = useCallback(async () => {
    setBusy(true);
    setErr(null);
    try {
      const p = await api.omegaPreview({ path, remote: remoteHost || undefined });
      setPreview(p);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }, [path, remoteHost]);

  useEffect(() => {
    void refreshPreview();
  }, [refreshPreview]);

  function toggleTier(n: number) {
    setTiers((prev) => ({ ...prev, [n]: !prev[n] }));
  }

  function selectAllTiers(on: boolean) {
    setTiers(Object.fromEntries(TIER_IDS.map((n) => [n, on])));
  }

  async function save() {
    if (!remoteHost) {
      setErr("Select a server");
      return;
    }
    if (!portBase) {
      setErr("PORT_BASE required (from linked uxplocal)");
      return;
    }
    if (!selectedTiers.length && !router) {
      setErr("Check at least one tier or the smart router");
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const pb = Number(portBase);
      if (!Number.isFinite(pb) || pb <= 0) {
        setErr("PORT_BASE must be a positive number");
        return;
      }
      const r = await api.omegaSave({
        path,
        remote: remoteHost,
        port_base: pb,
        tiers: selectedTiers,
        router,
      });
      if (r.ok === false || r.error || r.err) {
        setErr(r.error || r.err || "Save failed");
        return;
      }
      setLast(r);
      setMsg(
        `Saved ${r.written?.length || 0} profile(s) → ${r.path}` +
          (localName ? ` · via ${localName}` : ""),
      );
      await refreshPreview();
    } catch (e) {
      const raw = String(e);
      try {
        const j = JSON.parse(raw.replace(/^Error:\s*/, ""));
        setErr(j.error || j.err || raw);
      } catch {
        setErr(raw);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            <Wrench size={22} aria-hidden />
            {t("tools.title")}
          </h1>
          <p>{t("tools.sub")}</p>
        </div>
      </div>

      {err && <div className="banner error">{err}</div>}
      {msg && <div className="banner ok">{msg}</div>}

      <section className="panel">
        <h2>OmegaSwitchy</h2>
        <p className="panel-lead">
          Patch ZeroOmega / SwitchyOmega <span className="mono">options.bak</span> with SOCKS
          profiles <span className="mono">{"{REMOTE}-TierN"}</span> and smart router{" "}
          <span className="mono">{"{REMOTE}"}</span> pointing at the local uxplocal ports.
        </p>

        <div className="tools-grid">
          <label className="field">
            <span>Config file</span>
            <input
              className="mono"
              value={pathDraft}
              disabled={busy}
              onChange={(e) => setPathDraft(e.target.value)}
              onBlur={() => {
                const next = pathDraft.trim() || DEFAULT_PATH;
                setPathDraft(next);
                if (next !== path) setPath(next);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  (e.target as HTMLInputElement).blur();
                }
              }}
              placeholder={DEFAULT_PATH}
            />
          </label>

          <label className="field">
            <span>Server</span>
            <select
              value={remoteHost}
              disabled={busy || !remotes.length}
              onChange={(e) => setRemoteHost(e.target.value)}
            >
              {!remotes.length && <option value="">(no remotes)</option>}
              {remotes.map((r) => (
                <option key={r.host} value={r.host}>
                  {r.host}
                  {r.ip && r.ip !== r.host ? ` (${r.ip})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>PORT_BASE</span>
            <input
              className="mono"
              type="number"
              value={portBase}
              disabled={busy}
              onChange={(e) => setPortBase(e.target.value)}
              placeholder="5018"
            />
            <span className="meta">
              {localName ? `from ${localName}` : "set manually if no linked uxplocal"}
            </span>
          </label>
        </div>

        <div className="tier-checks">
          <div className="tier-checks-head">
            <span>
              <CheckSquare size={14} aria-hidden /> Tiers
            </span>
            <div className="toolbar">
              <button type="button" className="btn tiny" disabled={busy} onClick={() => selectAllTiers(true)}>
                All
              </button>
              <button type="button" className="btn tiny" disabled={busy} onClick={() => selectAllTiers(false)}>
                None
              </button>
            </div>
          </div>
          <div className="tier-check-grid">
            {TIER_IDS.map((n) => (
              <label key={n} className="tier-check">
                <input
                  type="checkbox"
                  checked={!!tiers[n]}
                  disabled={busy}
                  onChange={() => toggleTier(n)}
                />
                <span className="mono">
                  Tier{n}
                  {portBase ? ` → :${Number(portBase) * 10 + n}` : ""}
                </span>
              </label>
            ))}
            <label className="tier-check router-check">
              <input
                type="checkbox"
                checked={router}
                disabled={busy}
                onChange={() => setRouter((v) => !v)}
              />
              <span className="mono">
                Router ({remoteHost || "REMOTE"})
                {portBase ? ` → :${Number(portBase) * 10}` : ""}
              </span>
            </label>
          </div>
        </div>

        <div className="page-head" style={{ marginTop: 16, marginBottom: 0 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>Will write</h3>
            <p className="meta" style={{ marginTop: 4 }}>
              {planned.length
                ? planned.map((p) => `${p.name} (:${p.port})`).join(" · ")
                : "nothing selected"}
            </p>
          </div>
          <OpBar
            busy={busy}
            actions={[
              {
                id: "reload",
                label: "Reload bak",
                icon: RefreshCw,
                onClick: () => void refreshPreview(),
              },
              {
                id: "save",
                label: t("common.save"),
                primary: true,
                icon: Save,
                onClick: () => void save(),
              },
            ]}
          />
        </div>

        {last?.written?.length ? (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Profile</th>
                  <th>Kind</th>
                  <th>SOCKS</th>
                </tr>
              </thead>
              <tbody>
                {last.written.map((w) => (
                  <tr key={w.name}>
                    <td className="mono">{w.name}</td>
                    <td>{w.label || w.kind}</td>
                    <td className="mono">:{w.port}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {preview && (
          <details className="fold" style={{ marginTop: 16 }}>
            <summary>
              Existing in bak
              {preview.exists ? ` (${preview.related?.length || 0} related to ${remoteHost || "—"})` : " (file missing)"}
            </summary>
            {preview.related?.length ? (
              <ul className="result-list mono">
                {preview.related.map((r) => (
                  <li key={r.key}>
                    {r.name} → {r.host}:{r.port} ({r.scheme})
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No related FixedProfiles yet</p>
            )}
          </details>
        )}
      </section>
    </div>
  );
}
