import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  CATALOGS,
  LOCALES,
  formatMessage,
  type LocaleId,
  type MessageKey,
} from "./catalog";

const STORAGE_KEY = "uxp.locale";

type Ctx = {
  locale: LocaleId;
  setLocale: (id: LocaleId) => void;
  t: (key: MessageKey, vars?: Record<string, string | number | null | undefined>) => string;
  dir: "ltr" | "rtl";
};

const LocaleContext = createContext<Ctx | null>(null);

function detectLocale(): LocaleId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as LocaleId | null;
    if (saved && CATALOGS[saved]) return saved;
  } catch {
    /* ignore */
  }
  const nav = (navigator.language || "en").replace("-", "_");
  if (nav.startsWith("zh")) return "zh_CN";
  if (nav.startsWith("ja")) return "ja";
  if (nav.startsWith("ko")) return "ko";
  if (nav.startsWith("fr")) return "fr";
  if (nav.startsWith("de")) return "de";
  if (nav.startsWith("it")) return "it";
  if (nav.startsWith("es")) return "es_MX";
  if (nav.startsWith("ar")) return "ar";
  return "en";
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleId>(() => detectLocale());

  function setLocale(id: LocaleId) {
    setLocaleState(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  }

  const meta = LOCALES.find((l) => l.id === locale) || LOCALES[0];
  const dir = meta.dir || "ltr";

  useEffect(() => {
    document.documentElement.lang = meta.bcp47;
    document.documentElement.dir = dir;
  }, [meta.bcp47, dir]);

  const value = useMemo<Ctx>(() => {
    const dict = CATALOGS[locale] || CATALOGS.en;
    return {
      locale,
      setLocale,
      dir,
      t: (key, vars) => formatMessage(dict[key] || CATALOGS.en[key] || key, vars),
    };
  }, [locale, dir]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale outside provider");
  return ctx;
}
