import { FileText } from "lucide-react";
import { useState } from "react";

export default function LogViewer({
  files,
}: {
  files: Array<{ file: string; content: string }>;
}) {
  const [idx, setIdx] = useState(0);
  if (!files.length) {
    return (
      <p className="muted icon-gap">
        <FileText size={14} aria-hidden />
        No log files under instance log/
      </p>
    );
  }
  const cur = files[Math.min(idx, files.length - 1)];
  return (
    <div>
      <div className="field-row">
        <span className="field-icon">
          <FileText size={14} aria-hidden />
          Log file
        </span>
        <select value={idx} onChange={(e) => setIdx(Number(e.target.value))}>
          {files.map((f, i) => (
            <option key={f.file} value={i}>
              {f.file}
            </option>
          ))}
        </select>
      </div>
      <pre className="log-pre">{cur.content || "(empty)"}</pre>
    </div>
  );
}
