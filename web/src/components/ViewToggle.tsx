import { LayoutGrid, Table2 } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";

export type ViewMode = "cards" | "table";

type Props = {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
};

export default function ViewToggle({ value, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div className="view-toggle" role="group" aria-label="view">
      <button
        type="button"
        className={`btn tiny ${value === "cards" ? "primary" : ""}`}
        aria-pressed={value === "cards"}
        onClick={() => onChange("cards")}
        title={t("view.cards")}
      >
        <LayoutGrid size={14} aria-hidden />
        {t("view.cards")}
      </button>
      <button
        type="button"
        className={`btn tiny ${value === "table" ? "primary" : ""}`}
        aria-pressed={value === "table"}
        onClick={() => onChange("table")}
        title={t("view.table")}
      >
        <Table2 size={14} aria-hidden />
        {t("view.table")}
      </button>
    </div>
  );
}
