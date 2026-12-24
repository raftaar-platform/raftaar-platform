/**
 * Counter devices (T-059): USB/serial scales and barcode scanners. Pure helpers, unit tested.
 * Scanners act as a keyboard (type the code, then Enter), so they need no driver.
 */

export interface ScaleReading {
  readonly grams: number;
  /** False when the scale says the weight is still moving ("US"). Unknown counts as stable. */
  readonly stable: boolean;
}

const MAX_G = 100_000;

/**
 * One line from a scale -> grams. Understands the common formats:
 * "ST,GS,+  1.250kg", "US,NT,+0001.25 kg", "  850 g", "W: 1.2 KG", "2.5 lb".
 * Null for negative, zero-only noise, over 100 kg, or unreadable lines.
 */
export function parseScaleLine(line: string): ScaleReading | null {
  const s = line.trim();
  if (!s) return null;
  const m = /([+-])?\s*(\d{1,6}(?:[.,]\d{1,4})?)\s*(kg|g|lb|lbs)\b/i.exec(s);
  if (!m?.[2] || !m[3]) return null;
  if (m[1] === "-") return null;
  const value = Number(m[2].replace(",", "."));
  const unit = m[3].toLowerCase();
  const grams = Math.round(unit === "kg" ? value * 1000 : unit === "g" ? value : value * 453.59237);
  if (!Number.isFinite(grams) || grams <= 0 || grams > MAX_G) return null;
  return { grams, stable: !/^\s*US\b/i.test(s) };
}

/** Splits a growing serial text buffer into complete lines; returns the leftover tail. */
export function splitLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split(/\r\n|\r|\n/);
  const rest = parts.pop() ?? "";
  return { lines: parts.filter((p) => p.trim() !== ""), rest: rest.slice(-200) };
}

/** Typed kilograms ("1.25") -> grams, null when out of range. Same limit as booking. */
export function manualKg(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(s)) return null;
  const g = Math.round(Number(s) * 1000);
  return g >= 1 && g <= MAX_G ? g : null;
}

/** Common scale serial speeds; 9600 is the usual default. */
export const SCALE_BAUD_RATES = [9600, 4800, 2400, 19200] as const;

/** The obviously fake parcel printed by "Print test label". */
export const TEST_LABEL = {
  awb: "REPK0000000000",
  service: "intra_city",
  bookedAt: "2026-12-02T09:00:00Z",
  sellerName: "TEST LABEL - DO NOT SHIP",
  sellerPhone: null,
  originCity: "Islamabad",
  receiverName: "Test Printer",
  receiverPhone: "+923000000000",
  receiverAddress: "Printer check only. Not a real parcel.",
  destinationCity: "Islamabad",
  weightGrams: 1000,
  codMinor: 0,
} as const;
