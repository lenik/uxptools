import { LayoutGrid, Table2 } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";

export type ViewMode = "cards" | "table";

type Props = {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
};

/** Icon-only cards/table switcher (labels via title / aria). */
export default function ViewToggle({ value, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div className="view-toggle" role="group" aria-label="view">
      <button
        type="button"
        className={`btn tiny icon-btn ${value === "cards" ? "primary" : ""}`}
        aria-pressed={value === "cards"}
        aria-label={t("view.cards")}
        title={t("view.cards")}
        onClick={() => onChange("cards")}
      >
        <LayoutGrid size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={`btn tiny icon-btn ${value === "table" ? "primary" : ""}`}
        aria-pressed={value === "table"}
        aria-label={t("view.table")}
        title={t("view.table")}
        onClick={() => onChange("table")}
      >
        <Table2 size={14} aria-hidden />
      </button>
    </div>
  );
}
