/**
 * Design tokens taken from the Raftaar Express logo (T-035). The CSS variables in
 * tokens.css must match these values; a test checks that they do.
 */
export const color = {
  indigo: "#2E0970", // logo wordmark
  indigoDeep: "#1A0545",
  indigoNight: "#0F0329",
  indigoBright: "#4A1A9E",
  red: "#EC0702", // "EXPRESS"
  redDark: "#A30500",
  orange: "#FF7705", // parcel
  orangeDark: "#B34700",
  amber: "#FF9A3D",
  ink: "#1B1035",
  inkMuted: "#5A4E7A",
  inkSubtle: "#6B5F8A",
  line: "#ECE8F5",
  surface: "#FFFFFF",
  surfaceMuted: "#F7F5FC",
  page: "#F5F3FA",
  success: "#1F7A4D",
  successBg: "#E8F7EF",
  warningBg: "#FFF4EA",
  dangerBg: "#FDECEC",
  // v2 (T-510): strong action red that passes AA for small text, info and warning text
  redStrong: "#C80600",
  info: "#1F4FB8",
  infoBg: "#EAF0FD",
  warning: "#8A4300",
  neutralBg: "#EFECF6",
} as const;

/**
 * Parcel and task status tones (T-510). Every screen shows a status with the same colour pair
 * and always with a word (never colour alone). Each pair is tested for WCAG AA.
 */
export const tone = {
  neutral: { fg: color.inkMuted, bg: color.neutralBg },
  info: { fg: color.info, bg: color.infoBg },
  progress: { fg: color.indigo, bg: color.surfaceMuted },
  success: { fg: color.success, bg: color.successBg },
  warning: { fg: color.warning, bg: color.warningBg },
  danger: { fg: color.redDark, bg: color.dangerBg },
} as const;

/** Motion: quick and calm; everything stops under prefers-reduced-motion. */
export const motion = {
  fast: "120ms",
  standard: "200ms",
  slow: "320ms",
  easeStandard: "cubic-bezier(0.2, 0, 0, 1)",
  easeExit: "cubic-bezier(0.4, 0, 1, 1)",
} as const;

/** Elevation: 0 flat, 1 resting card, 2 raised (sticky bars, menus), 3 dialogs. */
export const elevation = {
  0: "none",
  1: "0 1px 2px rgba(27, 16, 53, 0.06), 0 4px 12px rgba(46, 9, 112, 0.06)",
  2: "0 8px 24px rgba(46, 9, 112, 0.12)",
  3: "0 24px 56px rgba(15, 3, 41, 0.28)",
} as const;

/** Type scale in px [size, line height]. Urdu (Nastaliq) uses the urdu scale: bigger and taller. */
export const type = {
  display: [40, 1.1],
  title: [28, 1.2],
  heading: [20, 1.3],
  body: [16, 1.5],
  small: [14, 1.45],
  caption: [12, 1.4],
} as const;
export const typeUrdu = {
  display: [36, 1.7],
  title: [26, 1.8],
  heading: [20, 1.9],
  body: [18, 2],
  small: [16, 2],
  caption: [14, 2],
} as const;

/** Minimum tap targets (docs/ux/accessibility-checklist.md). */
export const touch = { public: "44px", field: "48px" } as const;

export const layer = { header: 50, menu: 60, dialog: 100, toast: 110 } as const;

export const font = {
  heading: "'Space Grotesk', Inter, system-ui, sans-serif",
  body: "Inter, system-ui, sans-serif",
  urdu: "'Noto Nastaliq Urdu', serif",
} as const;

export const radius = { sm: "10px", md: "14px", lg: "20px", xl: "24px", pill: "999px" } as const;
export const space = {
  1: "4px",
  2: "8px",
  3: "12px",
  4: "16px",
  5: "24px",
  6: "32px",
  7: "48px",
  8: "64px",
} as const;

/** Text/background pairs used in the UI; each must meet WCAG AA (4.5:1). */
export const textPairs: readonly (readonly [string, string, string])[] = [
  ["ink on surface", color.ink, color.surface],
  ["muted on surface", color.inkMuted, color.surface],
  ["subtle on surface", color.inkSubtle, color.surface],
  ["subtle on muted surface", color.inkSubtle, color.surfaceMuted],
  ["white on indigo", color.surface, color.indigo],
  ["white on red", color.surface, color.red],
  ["orange-dark on warning", color.orangeDark, color.warningBg],
  ["success on success bg", color.success, color.successBg],
  ["red-dark on danger bg", color.redDark, color.dangerBg],
  ["indigo on surface", color.indigo, color.surface],
  ["white on strong red", color.surface, color.redStrong],
  ["info on info bg", color.info, color.infoBg],
  ["warning on warning bg", color.warning, color.warningBg],
  ...Object.entries(tone).map(([k, v]) => [`${k} tone`, v.fg, v.bg] as const),
];

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

/** WCAG contrast ratio between two #RRGGBB colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
