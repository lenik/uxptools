import { ScrollText, X } from "lucide-react";
import { useEscape } from "../hooks/useEscape";
import LogViewer from "./LogViewer";

export default function LogDialog({
  open,
  title,
  subtitle,
  files,
  onClose,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  files: Array<{ file: string; content: string }>;
  onClose: () => void;
}) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>
              <ScrollText size={18} aria-hidden /> {title}
            </h2>
            {subtitle && <p className="muted mono">{subtitle}</p>}
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Close">
            <X size={14} aria-hidden />
            Close
          </button>
        </div>
        <div className="modal-body">
          <LogViewer files={files} />
        </div>
      </div>
    </div>
  );
}
