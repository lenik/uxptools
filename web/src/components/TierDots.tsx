import { useEffect, useRef, useState } from "react";
import type { Channel } from "../api/client";
import { useLocale } from "../i18n/LocaleContext";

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

export type TierMenuTarget =
  | { kind: "tier"; tier: number; port?: number; listening?: boolean; label?: string }
  | { kind: "router"; port?: number; listening?: boolean };

type MenuState = {
  x: number;
  y: number;
  target: TierMenuTarget;
};

export default function TierDots({
  channels,
  router,
  systemProxyPort,
  defaultNodePort,
  onOpen,
  onToggleSystemProxy,
  onSetDefault,
}: {
  channels: Channel[];
  router?: { port?: number; listening?: boolean; summary?: string } | null;
  /** Current OS system-proxy SOCKS port (if set). */
  systemProxyPort?: number | null;
  /** Port of the Settings default node (if set). */
  defaultNodePort?: number | null;
  onOpen?: (target: TierMenuTarget) => void;
  onToggleSystemProxy?: (target: TierMenuTarget, nextEnabled: boolean) => void;
  onSetDefault?: (target: TierMenuTarget) => void;
}) {
  const { t } = useLocale();
  const byTier = new Map(channels.map((c) => [c.tier, c]));
  const items = Array.from({ length: 10 }, (_, i) => i + 1);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  function openMenu(e: React.MouseEvent, target: TierMenuTarget) {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, target });
  }

  function proxyChecked(tgt: TierMenuTarget): boolean {
    if (systemProxyPort == null) return false;
    return !!tgt.port && tgt.port === systemProxyPort;
  }

  function defaultChecked(tgt: TierMenuTarget): boolean {
    if (defaultNodePort == null) return false;
    return !!tgt.port && tgt.port === defaultNodePort;
  }

  const isRouterDefault =
    defaultNodePort != null && router?.port === defaultNodePort;

  return (
    <div className="tier-dots" role="list" aria-label="Proxy tiers">
      <span
        role="listitem"
        className={`tier-dot router ${router?.listening ? "up" : "down"}${
          isRouterDefault ? " default-node" : ""
        }`}
        style={
          router?.listening
            ? { background: ROUTER_COLOR, borderColor: ROUTER_COLOR }
            : undefined
        }
        title={
          (router?.summary || (router?.port ? `Router :${router.port}` : "Router")) +
          (isRouterDefault ? t("tier.title.default") : "")
        }
        onContextMenu={(e) =>
          openMenu(e, {
            kind: "router",
            port: router?.port,
            listening: router?.listening,
          })
        }
      >
        R
      </span>
      {items.map((tier) => {
        const ch = byTier.get(tier);
        const up = !!ch?.listening;
        const color = ch?.color || FALLBACK[(tier - 1) % FALLBACK.length];
        const isSys = systemProxyPort != null && ch?.port === systemProxyPort;
        const isDefault = defaultNodePort != null && ch?.port === defaultNodePort;
        return (
          <span
            key={tier}
            role="listitem"
            className={`tier-dot ${up ? "up" : "down"}${isSys ? " sysproxy" : ""}${isDefault ? " default-node" : ""}`}
            style={up ? { background: color, borderColor: color } : undefined}
            title={
              (ch?.summary || `tier ${tier}`) +
              (isDefault ? t("tier.title.default") : "") +
              (isSys ? t("tier.title.systemProxy") : "") +
              t("tier.title.rightClick")
            }
            onContextMenu={(e) =>
              openMenu(e, {
                kind: "tier",
                tier,
                port: ch?.port,
                listening: ch?.listening,
                label: ch?.label,
              })
            }
          >
            {labelFor(tier)}
          </span>
        );
      })}

      {menu && (
        <div
          ref={menuRef}
          className="tier-context-menu"
          style={{ left: menu.x, top: menu.y }}
          role="menu"
        >
          <button
            type="button"
            className="tier-context-item"
            role="menuitem"
            onClick={() => {
              onOpen?.(menu.target);
              setMenu(null);
            }}
          >
            {t("tier.menu.open")}
          </button>
          <button
            type="button"
            className="tier-context-item"
            role="menuitem"
            disabled={!menu.target.port || !onSetDefault}
            onClick={() => {
              onSetDefault?.(menu.target);
              setMenu(null);
            }}
          >
            <span className="tier-check">{defaultChecked(menu.target) ? "✓" : ""}</span>
            {t("tier.menu.setDefault")}
            {menu.target.port ? (
              <span className="muted mono" style={{ marginLeft: 8 }}>
                :{menu.target.port}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            className="tier-context-item"
            role="menuitem"
            disabled={!menu.target.port || !onToggleSystemProxy}
            onClick={() => {
              const next = !proxyChecked(menu.target);
              onToggleSystemProxy?.(menu.target, next);
              setMenu(null);
            }}
          >
            <span className="tier-check">{proxyChecked(menu.target) ? "✓" : ""}</span>
            {t("tier.menu.systemProxy")}
            {menu.target.port ? (
              <span className="muted mono" style={{ marginLeft: 8 }}>
                :{menu.target.port}
              </span>
            ) : null}
          </button>
        </div>
      )}
    </div>
  );
}
