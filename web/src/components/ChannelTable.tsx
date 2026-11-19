import type { Channel } from "../api/client";
import SortableTable, { type Column } from "./SortableTable";
import StatusBadge from "./StatusBadge";

export default function ChannelTable({ channels }: { channels: Channel[] }) {
  const columns: Column<Channel>[] = [
    { id: "tier", header: "Tier", sortValue: (c) => c.tier, cell: (c) => <span className="mono">{c.tier}</span> },
    { id: "label", header: "Protocol", sortValue: (c) => c.label || "", cell: (c) => c.label },
    { id: "priority", header: "Priority", sortValue: (c) => c.priority || "", cell: (c) => c.priority },
    {
      id: "port",
      header: "Local SOCKS",
      sortValue: (c) => c.port,
      cell: (c) => <span className="mono">:{c.port}</span>,
    },
    {
      id: "remote",
      header: "Remote",
      sortValue: (c) => c.remotePort ?? c.remote_port ?? 0,
      cell: (c) => <span className="mono">:{c.remotePort ?? c.remote_port ?? "—"}</span>,
    },
    {
      id: "latency",
      header: "Latency",
      sortValue: (c) => c.latencyMs ?? c.latency_ms ?? null,
      cell: (c) => {
        const lat = c.latencyMs ?? c.latency_ms;
        return <span className="mono">{lat != null ? `${Number(lat).toFixed(3)} ms` : "—"}</span>;
      },
    },
    {
      id: "state",
      header: "State",
      sortValue: (c) => (c.listening ? 1 : 0),
      cell: (c) => (
        <StatusBadge state={c.listening ? "up" : "down"}>{c.listening ? "UP" : "DOWN"}</StatusBadge>
      ),
    },
    { id: "detail", header: "Detail", sortValue: (c) => c.summary || "", cell: (c) => <span className="muted">{c.summary}</span> },
  ];

  return (
    <SortableTable
      columns={columns}
      rows={channels}
      rowKey={(c) => String(c.tier)}
      defaultSort="tier"
    />
  );
}
