import catalogJson from "../styles/themes/catalog.json";

export type ThemeEntry = {
  id: string;
  label: string;
  type: "light" | "dark" | string;
  group: string;
  family?: string;
};

export type ThemeCatalog = {
  default: string;
  groupOrder: string[];
  groupLabels: Record<string, string>;
  groups: Record<string, ThemeEntry[]>;
  themes?: ThemeEntry[];
};

export const themeCatalog = catalogJson as ThemeCatalog;
export const DEFAULT_THEME = themeCatalog.default || "light-moe-girl";
export const THEME_STORAGE_KEY = "uxp.web.theme";

export function themesInDisplayOrder(): Array<{ group: string; label: string; themes: ThemeEntry[] }> {
  const order = themeCatalog.groupOrder || ["minor", "vibe", "country"];
  return order.map((g) => ({
    group: g,
    label: themeCatalog.groupLabels?.[g] || g,
    themes: themeCatalog.groups?.[g] || [],
  }));
}
