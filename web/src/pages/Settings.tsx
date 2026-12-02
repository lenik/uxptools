import { Save, Settings as SettingsIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type ClientSettings, type DefaultNode } from "../api/client";
import OpBar from "../components/OpBar";
import type { MessageKey } from "../i18n/catalog";
import { useLocale } from "../i18n/LocaleContext";

const PROXY_MODES: {
  id: ClientSettings["proxy_mode"];
  title: MessageKey;
  help: MessageKey;
}[] = [
  { id: "none", title: "settings.proxy.none", help: "settings.proxy.noneHelp" },
  { id: "global", title: "settings.proxy.global", help: "settings.proxy.globalHelp" },
  { id: "smart", title: "settings.proxy.smart", help: "settings.proxy.smartHelp" },
  { id: "foreigns", title: "settings.proxy.foreigns", help: "settings.proxy.foreignsHelp" },
];

const DNS_MODES: {
  id: ClientSettings["dns_mode"];
  title: MessageKey;
  help: MessageKey;
}[] = [
  { id: "none", title: "settings.dns.none", help: "settings.dns.noneHelp" },
  { id: "global", title: "settings.dns.global", help: "settings.dns.globalHelp" },
  { id: "smart", title: "settings.dns.smart", help: "settings.dns.smartHelp" },
];

export default function SettingsPage() {
  const { t } = useLocale();
  const [cfg, setCfg] = useState<ClientSettings | null>(null);
  const [draft, setDraft] = useState<ClientSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function formatNode(n: DefaultNode | null | undefined): string {
    if (!n?.port) return t("settings.defaultNodeUnset");
    const who =
      n.kind === "router"
        ? t("settings.defaultNodeRouter", { instance: n.instance || "?" })
        : t("settings.defaultNodeTier", {
            instance: n.instance || "?",
            tier: n.tier ?? "?",
          });
    return `${who} · 127.0.0.1:${n.port}`;
  }

  const refresh = useCallback(async () => {
    setErr(null);
    try {
      const s = await api.getSettings();
      setCfg(s);
      setDraft({ ...s });
    } catch (e) {
      setErr(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      const r = await api.putSettings({
        proxy_mode: draft.proxy_mode,
        dns_mode: draft.dns_mode,
        default_node: draft.default_node,
        split_proxy_listen: draft.split_proxy_listen,
        split_dns_listen: draft.split_dns_listen,
      });
      if (r.ok === false) {
        setErr(r.error || t("settings.applyFailed"));
      } else {
        setOk(
          (r.actions || []).join(" · ") ||
            `proxy=${r.proxy_mode || draft.proxy_mode} dns=${r.dns_mode || draft.dns_mode}`,
        );
      }
      await refresh();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t("settings.title")}</h1>
          <p className="muted">{t("settings.sub")}</p>
        </div>
        <OpBar
          busy={busy}
          actions={[
            {
              id: "save",
              label: t("settings.apply"),
              icon: Save,
              primary: true,
              onClick: () => void save(),
            },
          ]}
        />
      </div>

      {err && <div className="err">{err}</div>}
      {ok && <div className="ok notice">{ok}</div>}

      {!draft ? (
        <p className="muted">{t("common.loading")}</p>
      ) : (
        <>
          <section className="section">
            <h2>
              <SettingsIcon size={16} style={{ verticalAlign: -2, marginRight: 6 }} />
              {t("settings.defaultNode")}
            </h2>
            <p className="mono">{formatNode(draft.default_node)}</p>
            <p className="muted" style={{ fontSize: 12 }}>
              {t("settings.defaultNodeHint")}
            </p>
          </section>

          <section className="section">
            <h2>{t("settings.proxyMode")}</h2>
            <div className="settings-mode-grid">
              {PROXY_MODES.map((m) => (
                <label
                  key={m.id}
                  className={`settings-mode ${draft.proxy_mode === m.id ? "on" : ""}`}
                >
                  <input
                    type="radio"
                    name="proxy_mode"
                    checked={draft.proxy_mode === m.id}
                    onChange={() => setDraft({ ...draft, proxy_mode: m.id })}
                  />
                  <span className="settings-mode-title">{t(m.title)}</span>
                  <span className="muted settings-mode-help">{t(m.help)}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="section">
            <h2>{t("settings.dnsMode")}</h2>
            <div className="settings-mode-grid">
              {DNS_MODES.map((m) => (
                <label
                  key={m.id}
                  className={`settings-mode ${draft.dns_mode === m.id ? "on" : ""}`}
                >
                  <input
                    type="radio"
                    name="dns_mode"
                    checked={draft.dns_mode === m.id}
                    onChange={() => setDraft({ ...draft, dns_mode: m.id })}
                  />
                  <span className="settings-mode-title">{t(m.title)}</span>
                  <span className="muted settings-mode-help">{t(m.help)}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="section fold">
            <details>
              <summary>{t("settings.advanced")}</summary>
              <dl className="kv" style={{ marginTop: 12 }}>
                <div>
                  <dt>{t("settings.splitProxy")}</dt>
                  <dd>
                    <input
                      className="mono"
                      value={draft.split_proxy_listen || ""}
                      onChange={(e) =>
                        setDraft({ ...draft, split_proxy_listen: e.target.value })
                      }
                    />
                  </dd>
                </div>
                <div>
                  <dt>{t("settings.splitDns")}</dt>
                  <dd>
                    <input
                      className="mono"
                      value={draft.split_dns_listen || ""}
                      onChange={(e) => setDraft({ ...draft, split_dns_listen: e.target.value })}
                    />
                  </dd>
                </div>
              </dl>
              {cfg?.path && (
                <p className="muted mono" style={{ fontSize: 11 }}>
                  {cfg.path}
                </p>
              )}
            </details>
          </section>
        </>
      )}
    </div>
  );
}
