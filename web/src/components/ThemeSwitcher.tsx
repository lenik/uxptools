import { Palette } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { themesInDisplayOrder } from "../theme/catalog";
import { useTheme } from "../theme/ThemeContext";
import { useEscape } from "../hooks/useEscape";

export default function ThemeSwitcher() {
  const { theme, setTheme, previewTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const groups = themesInDisplayOrder();

  const close = useCallback(() => {
    previewTheme(null);
    setOpen(false);
  }, [previewTheme]);

  useEscape(open, close);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, close]);

  return (
    <div className="theme-icon-wrap" ref={ref}>
      <button
        type="button"
        className="btn icon-btn"
        aria-label="Theme"
        title="Theme"
        aria-expanded={open}
        onClick={() =>
          setOpen((v) => {
            if (v) previewTheme(null);
            return !v;
          })
        }
      >
        <Palette size={16} aria-hidden />
      </button>
      {open && (
        <div
          className="theme-popover dialog"
          role="dialog"
          aria-label="Select theme"
          onMouseLeave={() => previewTheme(null)}
        >
          {groups.map((g) => (
            <div key={g.group} className="theme-group">
              <div className="theme-group-label">{g.label}</div>
              <div className="theme-group-list">
                {g.themes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`theme-option ${theme === t.id ? "active" : ""}`}
                    onMouseEnter={() => previewTheme(t.id)}
                    onFocus={() => previewTheme(t.id)}
                    onClick={() => {
                      setTheme(t.id);
                      close();
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
