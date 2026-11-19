import { Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LOCALES } from "../i18n/catalog";
import { useLocale } from "../i18n/LocaleContext";
import { useEscape } from "../hooks/useEscape";

export default function LocaleSwitcher() {
  const { locale, setLocale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEscape(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const current = LOCALES.find((l) => l.id === locale);

  return (
    <div className="theme-icon-wrap" ref={wrap}>
      <button
        type="button"
        className="btn icon-btn"
        title={t("locale.title")}
        aria-label={t("locale.title")}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Languages size={16} aria-hidden />
      </button>
      {open && (
        <div className="theme-popover locale-popover" role="listbox">
          <div className="theme-group-label">{t("locale.title")}</div>
          <div className="theme-group-list">
            {LOCALES.map((l) => (
              <button
                key={l.id}
                type="button"
                role="option"
                aria-selected={l.id === locale}
                className={`theme-option ${l.id === locale ? "active" : ""}`}
                onClick={() => {
                  setLocale(l.id);
                  setOpen(false);
                }}
              >
                <span className="locale-native">{l.native}</span>
                <span className="locale-code mono">{l.bcp47}</span>
              </button>
            ))}
          </div>
          <div className="locale-current muted">{current?.label}</div>
        </div>
      )}
    </div>
  );
}
