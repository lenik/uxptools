import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_THEME, THEME_STORAGE_KEY, themeCatalog, type ThemeEntry } from "./catalog";

type ThemeCtx = {
  theme: string;
  setTheme: (id: string) => void;
  /** Temporarily paint a theme (hover). Pass null to restore the committed theme. */
  previewTheme: (id: string | null) => void;
};

const Ctx = createContext<ThemeCtx>({
  theme: DEFAULT_THEME,
  setTheme: () => {},
  previewTheme: () => {},
});

function findTheme(id: string): ThemeEntry | undefined {
  const flat = themeCatalog.themes?.find((t) => t.id === id);
  if (flat) return flat;
  for (const list of Object.values(themeCatalog.groups || {})) {
    const hit = list.find((t) => t.id === id);
    if (hit) return hit;
  }
  return undefined;
}

function isDarkTheme(id: string, entry?: ThemeEntry): boolean {
  if (entry?.type === "dark") return true;
  if (entry?.type === "light") return false;
  return id.startsWith("dark-") || id === "ms-dos" || id === "matrix-ii";
}

export function applyTheme(id: string) {
  const root = document.documentElement;
  root.setAttribute("data-theme", id);
  root.classList.toggle("dark", isDarkTheme(id, findTheme(id)));
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME;
    } catch {
      return DEFAULT_THEME;
    }
  });
  const themeRef = useRef(theme);
  const previewRef = useRef<string | null>(null);

  useEffect(() => {
    themeRef.current = theme;
    if (previewRef.current == null) applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const setTheme = useCallback((id: string) => {
    previewRef.current = null;
    setThemeState(id);
    applyTheme(id);
  }, []);

  const previewTheme = useCallback((id: string | null) => {
    previewRef.current = id;
    applyTheme(id ?? themeRef.current);
  }, []);

  const value = useMemo(
    () => ({ theme, setTheme, previewTheme }),
    [theme, setTheme, previewTheme],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  return useContext(Ctx);
}
