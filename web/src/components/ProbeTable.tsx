import type { ProbeRow } from "../api/client";
import SortableTable, { type Column } from "./SortableTable";
import StatusBadge from "./StatusBadge";

export default function ProbeTable({ rows }: { rows: ProbeRow[] }) {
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

  return (
    <SortableTable
      columns={columns}
      rows={rows}
      rowKey={(r) => `${r.kind}-${r.port}-${r.target}`}
      defaultSort="loss"
      defaultDir="desc"
    />
  );
}
