import { Link } from "react-router-dom";
import type { Channel } from "../api/client";
import SortableTable, { type Column } from "./SortableTable";
import StatusBadge from "./StatusBadge";

export default function ChannelTable({
  channels,
  busy,
  highlightTier,
  instanceName,
  onToggle,
}: {
  channels: Channel[];
  busy?: boolean;
  highlightTier?: number;
  /** When set, tier cells link to `/local/:name/channel/:tier`. */
  instanceName?: string;
  onToggle?: (tier: number, nextUp: boolean) => void;
}) {
  const columns: Column<Channel>[] = [
    {
      id: "tier",
      header: "Tier",
      sortValue: (c) => c.tier,
      cell: (c) => {
        const cls = `mono${highlightTier === c.tier ? " tier-row-hl" : ""}`;
        if (instanceName) {
          return (
            <Link
              className={cls}
              to={`/local/${encodeURIComponent(instanceName)}/channel/${c.tier}`}
            >
              {c.tier}
            </Link>
          );
        }
        return <span className={cls}>{c.tier}</span>;
      },
    },
    { id: "label", header: "Protocol", sortValue: (c) => c.label || "", cell: (c) => c.label },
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
      id: "pid",
      header: "PID",
      sortValue: (c) => c.pid ?? 0,
      cell: (c) => <span className="mono">{c.pid ?? "—"}</span>,
    },
    {
      id: "process",
      header: "Process",
      sortValue: (c) => c.process || "",
      cell: (c) => <span className="mono">{c.process || "—"}</span>,
    },
    {
      id: "conn",
      header: "Reqs",
      sortValue: (c) => c.connections ?? 0,
      cell: (c) => <span className="mono">{c.connections ?? 0}</span>,
    },
    {
      id: "rx",
      header: "RX",
      sortValue: (c) => c.rx_bytes ?? c.rxBytes ?? 0,
      cell: (c) => <span className="mono">{c.rx_human || c.rxHuman || "—"}</span>,
    },
    {
      id: "tx",
      header: "TX",
      sortValue: (c) => c.tx_bytes ?? c.txBytes ?? 0,
      cell: (c) => <span className="mono">{c.tx_human || c.txHuman || "—"}</span>,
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
        <StatusBadge
          state={c.listening ? "up" : "down"}
          toggle={!!onToggle}
          disabled={busy}
          title={c.listening ? "Click to stop tier" : "Click to start tier"}
          onClick={
            onToggle
              ? () => {
                  if (busy) return;
                  onToggle(c.tier, !c.listening);
                }
              : undefined
          }
        >
          {c.listening ? "UP" : "DOWN"}
        </StatusBadge>
      ),
    },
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
