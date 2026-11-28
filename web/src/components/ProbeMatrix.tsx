import { ArrowDown, ArrowUp, ArrowUpDown, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import type { ProbeRow } from "../api/client";

/** 0–100: FAIL→0; OK→latency-weighted (faster = higher). */
export function cellScore(r: ProbeRow | undefined): number | null {
  if (!r) return null;
  if (!r.ok) return 0;
  const lat = r.latencyMs ?? 5000;
  return Math.max(0, Math.min(100, Math.round(100 - lat / 40)));
}

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return Math.round((nums.reduce((s, n) => s + n, 0) / nums.length) * 10) / 10;
}

function buildCsv(
  proxies: string[],
  targets: string[],
  cell: Map<string, ProbeRow>,
  rowScore: Map<string, number | null>,
  colScore: Map<string, number | null>,
): string {
  const header = ["proxy", ...targets, "avg_score"];
  const lines = [header.join(",")];
  for (const pk of proxies) {
    const cols = targets.map((t) => {
      const s = cellScore(cell.get(`${pk}\0${t}`));
      return s == null ? "" : String(s);
    });
    const rs = rowScore.get(pk);
    lines.push([pk, ...cols, rs == null ? "" : String(rs)].join(","));
  }
  const foot = [
    "avg_score",
    ...targets.map((t) => {
      const s = colScore.get(t);
      return s == null ? "" : String(s);
    }),
    "",
  ];
  lines.push(foot.join(","));
  return lines.join("\n");
}

export default function ProbeMatrix({
  rows,
  showCopy = true,
}: {
  rows: ProbeRow[];
  showCopy?: boolean;
}) {
  const [sortKey, setSortKey] = useState<string>("score");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [copied, setCopied] = useState(false);

  const { proxies, targets, cell, rowScore, colScore } = useMemo(() => {
    const proxies: string[] = [];
    const proxySeen = new Set<string>();
    const targets: string[] = [];
    const targetSeen = new Set<string>();
    const cell = new Map<string, ProbeRow>();

    for (const r of rows) {
      if (!proxySeen.has(r.kind)) {
        proxySeen.add(r.kind);
        proxies.push(r.kind);
      }
      if (!targetSeen.has(r.target)) {
        targetSeen.add(r.target);
        targets.push(r.target);
      }
      cell.set(`${r.kind}\0${r.target}`, r);
    }

    const rowScore = new Map<string, number | null>();
    for (const pk of proxies) {
      const scores = targets
        .map((t) => cellScore(cell.get(`${pk}\0${t}`)))
        .filter((s): s is number => s != null);
      rowScore.set(pk, avg(scores));
    }

    const colScore = new Map<string, number | null>();
    for (const t of targets) {
      const scores = proxies
        .map((pk) => cellScore(cell.get(`${pk}\0${t}`)))
        .filter((s): s is number => s != null);
      colScore.set(t, avg(scores));
    }

    return { proxies, targets, cell, rowScore, colScore };
  }, [rows]);

  const sortedProxies = useMemo(() => {
    const copy = [...proxies];
    copy.sort((a, b) => {
      let va: string | number | null;
      let vb: string | number | null;
      if (sortKey === "proxy") {
        va = a;
        vb = b;
      } else if (sortKey === "score") {
        va = rowScore.get(a) ?? -1;
        vb = rowScore.get(b) ?? -1;
      } else {
        va = cellScore(cell.get(`${a}\0${sortKey}`)) ?? -1;
        vb = cellScore(cell.get(`${b}\0${sortKey}`)) ?? -1;
      }
      let cmp = 0;
      if (typeof va === "number" && typeof vb === "number") cmp = va - vb;
      else cmp = String(va).localeCompare(String(vb), undefined, { numeric: true });
      return dir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [proxies, sortKey, dir, cell, rowScore]);

  const sortedTargets = useMemo(() => {
    // Keep target order stable unless sorting by a meta that reorders columns —
    // column order follows colScore when sortKey === "targets".
    if (sortKey !== "targets") return targets;
    const copy = [...targets];
    copy.sort((a, b) => {
      const va = colScore.get(a) ?? -1;
      const vb = colScore.get(b) ?? -1;
      return dir === "asc" ? va - vb : vb - va;
    });
    return copy;
  }, [targets, sortKey, dir, colScore]);

  if (!rows.length) return null;

  function toggle(id: string) {
    if (sortKey === id) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(id);
      setDir(id === "proxy" ? "asc" : "desc");
    }
  }

  function SortIcon({ id }: { id: string }) {
    if (sortKey !== id) return <ArrowUpDown size={11} aria-hidden />;
    return dir === "asc" ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />;
  }

  async function copyCsv() {
    const text = buildCsv(sortedProxies, sortedTargets, cell, rowScore, colScore);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <div className="probe-matrix-wrap">
      {showCopy && (
        <div className="probe-matrix-toolbar">
          <span className="muted">
            Score 0–100 (FAIL=0; OK≈100−latency/40). Row/col = average.
          </span>
          <button type="button" className="btn" onClick={() => void copyCsv()}>
            <Copy size={14} aria-hidden />
            {copied ? "Copied" : "Copy CSV"}
          </button>
        </div>
      )}
      <table className="probe-matrix">
        <thead>
          <tr>
            <th>
              <button type="button" className="th-sort" onClick={() => toggle("proxy")}>
                Proxy <SortIcon id="proxy" />
              </button>
            </th>
            {sortedTargets.map((t) => (
              <th key={t} title={t}>
                <button type="button" className="th-sort" onClick={() => toggle(t)}>
                  {t.length > 8 ? `${t.slice(0, 7)}…` : t} <SortIcon id={t} />
                </button>
              </th>
            ))}
            <th>
              <button type="button" className="th-sort" onClick={() => toggle("score")}>
                Avg <SortIcon id="score" />
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {sortedProxies.map((pk) => {
            const rs = rowScore.get(pk);
            return (
              <tr key={pk}>
                <th className="mono">{pk}</th>
                {sortedTargets.map((t) => {
                  const r = cell.get(`${pk}\0${t}`);
                  const s = cellScore(r);
                  const label = !r ? "—" : !r.ok ? "×" : s != null ? String(s) : "OK";
                  return (
                    <td
                      key={t}
                      className={`mono probe-cell ${r ? (r.ok ? "ok" : "fail") : ""}`}
                      title={
                        r
                          ? `${pk} → ${r.label}: ${r.ok ? "OK" : "FAIL"} ${r.latencyMs ?? "—"}ms loss=${r.packetLoss}% score=${s ?? "—"}`
                          : undefined
                      }
                    >
                      {label}
                    </td>
                  );
                })}
                <td className="mono probe-avg">{rs != null ? rs.toFixed(1) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th>
              <button type="button" className="th-sort" onClick={() => toggle("targets")}>
                Avg <SortIcon id="targets" />
              </button>
            </th>
            {sortedTargets.map((t) => {
              const s = colScore.get(t);
              return (
                <td key={t} className="mono probe-avg">
                  {s != null ? s.toFixed(1) : "—"}
                </td>
              );
            })}
            <td className="mono probe-avg">
              {avg([...rowScore.values()].filter((s): s is number => s != null))?.toFixed(1) ?? "—"}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
