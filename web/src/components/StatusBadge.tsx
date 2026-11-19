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
}: {
  state: "up" | "down" | "warn" | "info";
  children: ReactNode;
}) {
  const Icon = ICONS[state] || Info;
  return (
    <span className={`badge badge-${state}`}>
      <Icon size={12} aria-hidden />
      {children}
    </span>
  );
}
