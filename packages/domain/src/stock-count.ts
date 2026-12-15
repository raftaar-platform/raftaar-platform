/**
 * Node daily stock count (T-137, FL-32). Pure.
 * Staff scan every parcel on the shelf without seeing the system figure (blind count). At day
 * close the scans are compared with the parcels the system says are at the node. Any difference
 * needs a written note from the hub manager before the day can close.
 */

/** Parcel states that mean "physically on this node's shelf". */
export const ON_SHELF_STATES = ["IN_HUB", "DEST_HUB", "ON_HOLD", "RTO_INITIATED"] as const;

export interface StockVariance {
  readonly expected: number;
  readonly counted: number;
  readonly matched: number;
  /** In the system but not scanned. */
  readonly missing: readonly string[];
  /** Scanned but the system says it is not here. */
  readonly extra: readonly string[];
}

export function stockVariance(
  expected: readonly string[],
  scanned: readonly string[],
): StockVariance {
  const exp = new Set(expected.map((a) => a.toUpperCase()));
  const got = new Set(scanned.map((a) => a.toUpperCase()));
  const missing = [...exp].filter((a) => !got.has(a)).sort();
  const extra = [...got].filter((a) => !exp.has(a)).sort();
  return {
    expected: exp.size,
    counted: got.size,
    matched: exp.size - missing.length,
    missing,
    extra,
  };
}

export function closeNeedsNote(v: StockVariance): boolean {
  return v.missing.length > 0 || v.extra.length > 0;
}

/** Business date of the count in Pakistan time (YYYY-MM-DD). */
export function businessDate(now: Date, timeZone = "Asia/Karachi"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
