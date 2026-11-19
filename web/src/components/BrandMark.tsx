/** Compact mark: multi-path lanes converging into one egress — uxp proxy semantics. */
export default function BrandMark({ size = 28 }: { size?: number }) {
  const gid = `uxp-mark-g-${size}`;
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={gid} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--primary)" />
          <stop offset="100%" stopColor="color-mix(in srgb, var(--primary) 35%, var(--accent))" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill={`url(#${gid})`} />
      {/* three inbound lanes */}
      <path
        d="M7 9.5 C12 9.5 14 16 18.5 16"
        fill="none"
        stroke="color-mix(in srgb, var(--card) 92%, white)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M7 16 H18.5"
        fill="none"
        stroke="color-mix(in srgb, var(--card) 92%, white)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M7 22.5 C12 22.5 14 16 18.5 16"
        fill="none"
        stroke="color-mix(in srgb, var(--card) 92%, white)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* egress */}
      <path
        d="M18.5 16 H24.5"
        fill="none"
        stroke="color-mix(in srgb, var(--card) 92%, white)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M22.2 12.8 L25.5 16 L22.2 19.2"
        fill="none"
        stroke="color-mix(in srgb, var(--card) 92%, white)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
