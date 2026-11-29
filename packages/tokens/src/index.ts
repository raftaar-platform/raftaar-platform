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
} as const;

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
