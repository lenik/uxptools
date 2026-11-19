import type { LucideIcon } from "lucide-react";

type Props = {
  busy?: boolean;
  actions: Array<{
    id: string;
    label: string;
    primary?: string | boolean;
    danger?: boolean;
    disabled?: boolean;
    icon?: LucideIcon;
    onClick: () => void;
  }>;
};

export default function OpBar({ busy, actions }: Props) {
  return (
    <div className="toolbar opbar">
      {actions.map((a) => {
        const Icon = a.icon;
        return (
          <button
            key={a.id}
            className={`btn ${a.primary ? "primary" : ""} ${a.danger ? "danger" : ""}`}
            disabled={busy || a.disabled}
            onClick={a.onClick}
          >
            {Icon ? <Icon size={14} aria-hidden /> : null}
            {a.label}
          </button>
        );
      })}
    </div>
  );
}
