import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_THEME, THEME_STORAGE_KEY, themeCatalog } from "./catalog";

type ThemeCtx = {
  theme: string;
  setTheme: (id: string) => void;
};

const Ctx = createContext<ThemeCtx>({ theme: DEFAULT_THEME, setTheme: () => {} });

function applyTheme(id: string) {
  const root = document.documentElement;
  root.setAttribute("data-theme", id);
  const entry = themeCatalog.themes?.find((t) => t.id === id);
  const isDark = entry?.type === "dark" || id.startsWith("dark-") || id === "ms-dos" || id === "matrix-ii";
  root.classList.toggle("dark", !!isDark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME;
    } catch {
      return DEFAULT_THEME;
    }
  });

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const setTheme = useCallback((id: string) => setThemeState(id), []);
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  return useContext(Ctx);
}
