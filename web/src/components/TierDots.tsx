import type { Channel } from "../api/client";

const FALLBACK = [
  "#5b8def",
  "#6c5ce7",
  "#00b894",
  "#00cec9",
  "#fd79a8",
  "#e17055",
  "#fdcb6e",
  "#55efc4",
  "#a29bfe",
  "#ff7675",
];

const ROUTER_COLOR = "#636e72";

function labelFor(tier: number): string {
  return tier === 10 ? "a" : String(tier);
}

export default function TierDots({
  channels,
  router,
}: {
  channels: Channel[];
  router?: { port?: number; listening?: boolean; summary?: string } | null;
}) {
  const byTier = new Map(channels.map((c) => [c.tier, c]));
  const items = Array.from({ length: 10 }, (_, i) => i + 1);

  return (
    <div className="tier-dots" role="list" aria-label="Proxy tiers">
      <span
        role="listitem"
        className={`tier-dot router ${router?.listening ? "up" : "down"}`}
        style={
          router?.listening
            ? { background: ROUTER_COLOR, borderColor: ROUTER_COLOR }
            : undefined
        }
        title={router?.summary || (router?.port ? `Router :${router.port}` : "Router")}
      >
        R
      </span>
      {items.map((tier) => {
        const ch = byTier.get(tier);
        const up = !!ch?.listening;
        const color = ch?.color || FALLBACK[(tier - 1) % FALLBACK.length];
        return (
          <span
            key={tier}
            role="listitem"
            className={`tier-dot ${up ? "up" : "down"}`}
            style={up ? { background: color, borderColor: color } : undefined}
            title={ch?.summary || `tier ${tier}`}
          >
            {labelFor(tier)}
          </span>
        );
      })}
    </div>
  );
}
