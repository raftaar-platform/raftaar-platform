/** Decorative moving road with a Raftaar rider (T-167). Pure CSS animation; still when motion is reduced. */
export function RiderRoad({ dark = true }: { readonly dark?: boolean }) {
  return (
    <div className={`rx-road${dark ? " rx-road--dark" : ""}`} aria-hidden="true">
      <div className="rx-road__city" />
      <div className="rx-road__lane" />
      <svg className="rx-road__rider" viewBox="0 0 124 84" width="124" height="84">
        <g className="rx-road__bob">
          {/* delivery box */}
          <rect x="10" y="20" width="30" height="26" rx="4" fill="#ff7705" />
          <text x="25" y="39" textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff">
            R
          </text>
          {/* scooter body */}
          <path d="M16 62 Q18 48 36 48 H66 L82 30 H90 L84 50 Q102 52 106 64 H16 Z" fill="#ec0702" />
          <path d="M82 30 L94 24" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          {/* rider */}
          <path d="M50 46 L60 22" stroke="#ffb066" strokeWidth="11" strokeLinecap="round" />
          <path d="M60 26 L84 30" stroke="#ffb066" strokeWidth="6" strokeLinecap="round" />
          <path
            d="M52 46 L70 50 L72 60"
            stroke="#3d138c"
            strokeWidth="7"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="64" cy="12" r="9" fill="#ec0702" stroke="currentColor" strokeWidth="2" />
          <path d="M66 9 h7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g className="rx-road__wheel" style={{ transformOrigin: "28px 68px" }}>
          <circle cx="28" cy="68" r="12" fill="#14033a" stroke="currentColor" strokeWidth="4" />
          <path d="M28 58 V78 M18 68 H38" stroke="currentColor" strokeWidth="1.5" />
        </g>
        <g className="rx-road__wheel" style={{ transformOrigin: "96px 68px" }}>
          <circle cx="96" cy="68" r="12" fill="#14033a" stroke="currentColor" strokeWidth="4" />
          <path d="M96 58 V78 M86 68 H106" stroke="currentColor" strokeWidth="1.5" />
        </g>
      </svg>
    </div>
  );
}
