import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";

const ICONS = {
  up: CheckCircle2,
  down: XCircle,
  warn: AlertTriangle,
  info: Info,
} as const;

export default function StatusBadge({
  state,
  children,
  toggle,
  disabled,
  title,
  onClick,
}: {
  state: "up" | "down" | "warn" | "info";
  children: ReactNode;
  toggle?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?: () => void;
}) {
  const Icon = ICONS[state] || Info;
  if (toggle && onClick) {
    return (
      <button
        type="button"
        className={`badge badge-${state} badge-toggle`}
        disabled={disabled}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onClick();
        }}
      >
        <Icon size={12} aria-hidden />
        {children}
      </button>
    );
  }
  return (
    <span className={`badge badge-${state}`} title={title}>
      <Icon size={12} aria-hidden />
      {children}
    </span>
  );
}
