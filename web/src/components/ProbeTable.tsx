import { Copy } from "lucide-react";
import { useState } from "react";
import type { ProbeRow } from "../api/client";
import { cellScore } from "./ProbeMatrix";
import SortableTable, { type Column } from "./SortableTable";
import StatusBadge from "./StatusBadge";

function rowsToCsv(rows: ProbeRow[]): string {
  const header = [
    "proxy",
    "port",
    "target",
    "label",
    "region",
    "ok",
    "latency_ms",
    "latency_min_ms",
    "latency_max_ms",
    "packet_loss_pct",
    "http_code",
    "ok_count",
    "attempts",
    "score",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.kind,
        r.port,
        r.target,
        JSON.stringify(r.label ?? ""),
        r.region,
        r.ok ? 1 : 0,
        r.latencyMs ?? "",
        r.latencyMinMs ?? "",
        r.latencyMaxMs ?? "",
        r.packetLoss,
        r.httpCode,
        r.okCount,
        r.attempts,
        cellScore(r) ?? "",
      ].join(","),
    );
  }
  return lines.join("\n");
}

export default function ProbeTable({
  rows,
  showCopy = true,
}: {
  rows: ProbeRow[];
  showCopy?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const columns: Column<ProbeRow>[] = [
    { id: "kind", header: "Proxy", sortValue: (r) => r.kind, cell: (r) => <span className="mono">{r.kind}</span> },
    { id: "port", header: "Port", sortValue: (r) => r.port, cell: (r) => <span className="mono">:{r.port}</span> },
    { id: "target", header: "Target", sortValue: (r) => r.label, cell: (r) => r.label },
    { id: "region", header: "Region", sortValue: (r) => r.region, cell: (r) => r.region },
    {
      id: "ok",
      header: "Result",
      sortValue: (r) => (r.ok ? 1 : 0),
      cell: (r) => <StatusBadge state={r.ok ? "up" : "down"}>{r.ok ? "OK" : "FAIL"}</StatusBadge>,
    },
    {
      id: "score",
      header: "Score",
      sortValue: (r) => cellScore(r),
      cell: (r) => {
        const s = cellScore(r);
        return <span className="mono">{s != null ? s : "—"}</span>;
      },
    },
    {
      id: "latency",
      header: "Latency",
      sortValue: (r) => r.latencyMs,
      cell: (r) => (
        <span className="mono">
          {r.latencyMs != null ? `${r.latencyMs} ms` : "—"}
          {r.latencyMinMs != null && r.latencyMaxMs != null
            ? ` (${r.latencyMinMs}–${r.latencyMaxMs})`
            : ""}
        </span>
      ),
    },
    {
      id: "loss",
      header: "Packet loss",
      sortValue: (r) => r.packetLoss,
      cell: (r) => <span className="mono">{r.packetLoss}%</span>,
    },
    {
      id: "http",
      header: "HTTP",
      sortValue: (r) => r.httpCode,
      cell: (r) => <span className="mono">{r.httpCode}</span>,
    },
    {
      id: "attempts",
      header: "OK/N",
      sortValue: (r) => r.okCount,
      cell: (r) => (
        <span className="mono">
          {r.okCount}/{r.attempts}
        </span>
      ),
    },
  ];

  async function copyCsv() {
    const text = rowsToCsv(rows);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div>
      {showCopy && (
        <div className="probe-matrix-toolbar">
          <span className="muted">{rows.length} rows</span>
          <button type="button" className="btn" onClick={() => void copyCsv()}>
            <Copy size={14} aria-hidden />
            {copied ? "Copied" : "Copy CSV"}
          </button>
        </div>
      )}
      <SortableTable
        columns={columns}
        rows={rows}
        rowKey={(r) => `${r.kind}-${r.port}-${r.target}`}
        defaultSort="score"
        defaultDir="asc"
      />
    </div>
  );
}
