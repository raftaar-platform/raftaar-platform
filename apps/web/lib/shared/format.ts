/**
 * Shared display and input helpers used across every screen. One place for:
 * money (paisa → "Rs 1,234"), Pakistan time, and ID checks. Add new shared helpers here
 * instead of copying them into a feature file.
 */

/** Rs with thousands separators, whole rupees (amounts are stored in paisa). */
export function rs(minor: number): string {
  return `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
}

/** Loose UUID shape check for ids coming from forms and URLs (the database checks the rest). */
export const UUID = /^[0-9a-f-]{36}$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Short Pakistan date and time, e.g. "24 Dec, 10:30". Empty string for a bad date. */
export function pkTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
