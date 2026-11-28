import { Loader2, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useEscape } from "../hooks/useEscape";

export type ProgressLine = { channel: string; text: string; elapsedMs?: number };

export default function ProgressDialog({
  open,
  title,
  subtitle,
  lines,
  pct,
  etaMs,
  elapsedMs,
  done,
  ok,
  onClose,
  resultSummary,
  resultPanel,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  lines: ProgressLine[];
  pct: number;
  etaMs: number | null;
  elapsedMs: number;
  done: boolean;
  ok: boolean | null;
  onClose: () => void;
  /** Short line under the progress bar when finished (e.g. "180/220 ok · 81.8%"). */
  resultSummary?: string | null;
  /** Extra UI when finished (matrix / table). */
  resultPanel?: ReactNode;
}) {
  const preRef = useRef<HTMLPreElement>(null);
  useEscape(open && done, onClose);

  useEffect(() => {
    if (preRef.current && !done) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [lines.length, done]);

  if (!open) return null;

  const eta =
    !done && etaMs != null
      ? etaMs < 1000
        ? "<1s"
        : `~${Math.ceil(etaMs / 1000)}s`
      : done
        ? "done"
        : "…";

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal modal-wide" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h2>
              {!done && <Loader2 size={16} className="spin" aria-hidden />}
              {title}
            </h2>
            {subtitle && <p className="muted">{subtitle}</p>}
            <p className="mono muted" style={{ marginTop: 6 }}>
              elapsed {(elapsedMs / 1000).toFixed(1)}s · ETA {eta}
              {done && ok != null ? (ok ? " · OK" : " · FAILED") : ""}
              {done && resultSummary ? ` · ${resultSummary}` : ""}
            </p>
          </div>
          {done && (
            <button type="button" className="btn" onClick={onClose}>
              <X size={14} aria-hidden />
              Close
            </button>
          )}
        </div>
        <div className="modal-body">
          <div className="progress-track" aria-hidden>
            <div className="progress-fill" style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
          </div>
          {done && resultPanel ? (
            <div className="progress-result-panel">{resultPanel}</div>
          ) : (
            <pre ref={preRef} className="log-pre progress-log">
              {lines.length
                ? lines.map((l) => `${l.channel === "stderr" ? "! " : "  "}${l.text}`).join("\n")
                : "Starting…"}
            </pre>
          )}
          {done && (
            <details className="progress-log-fold">
              <summary>Raw log ({lines.length} lines)</summary>
              <pre className="log-pre progress-log">
                {lines.map((l) => `${l.channel === "stderr" ? "! " : "  "}${l.text}`).join("\n")}
              </pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
