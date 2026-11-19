import { History, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type AboutInfo, type ChangelogEntry } from "../api/client";
import { useEscape } from "../hooks/useEscape";
import { useLocale } from "../i18n/LocaleContext";

export default function AboutPage() {
  const { t } = useLocale();
  const [info, setInfo] = useState<AboutInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    void api
      .about()
      .then(setInfo)
      .catch((e) => setErr(String(e)));
  }, []);

  useEscape(historyOpen, () => setHistoryOpen(false));

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            <Info size={26} aria-hidden />
            {t("about.title")}
          </h1>
          <p>{t("about.sub")}</p>
        </div>
        <div className="toolbar">
          <button className="btn" type="button" onClick={() => setHistoryOpen(true)}>
            <History size={14} aria-hidden />
            {t("common.history")}
          </button>
        </div>
      </div>

      {err && <div className="err">{err}</div>}

      <section className="panel">
        <dl className="about-dl">
          <div>
            <dt>{t("about.version")}</dt>
            <dd className="mono">{info?.version || "…"}</dd>
          </div>
          <div>
            <dt>{t("about.repo")}</dt>
            <dd className="mono">{info?.repo || "—"}</dd>
          </div>
          <div>
            <dt>{t("about.instanceRoot")}</dt>
            <dd className="mono">{info?.instanceRoot || "—"}</dd>
          </div>
        </dl>
      </section>

      {historyOpen && (
        <ChangelogDialog
          entries={info?.changelog || []}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
}

function ChangelogDialog({
  entries,
  onClose,
}: {
  entries: ChangelogEntry[];
  onClose: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="changelog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2 id="changelog-title">{t("about.historyTitle")}</h2>
            <p className="muted">{t("about.historyLead")}</p>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
        <div className="modal-body changelog">
          {!entries.length && <p className="muted">{t("common.loading")}</p>}
          {entries.map((e) => (
            <article key={`${e.version}-${e.date}`} className="changelog-entry">
              <header>
                <h3 className="mono">
                  {e.package} {e.version}
                </h3>
                <div className="meta">
                  {e.distribution}
                  {e.urgency ? ` · ${t("about.urgency", { u: e.urgency })}` : ""}
                  {e.date ? ` · ${e.date}` : ""}
                </div>
                {e.maintainer && <div className="meta">{e.maintainer}</div>}
              </header>
              <ul>
                {e.changes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
