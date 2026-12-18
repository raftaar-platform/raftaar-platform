/**
 * Pricing admin rules (T-145, ADR 0029): what a draft rate row may hold, and how big a change
 * from the live rates needs a warning before a second admin activates it.
 */
export interface RateEdit {
  readonly baseMinor: number;
  readonly perExtraKgMinor: number;
  readonly codFeeBps: number;
  readonly codFeeMinMinor: number;
}

export type RateProblem = "base" | "extra" | "cod_bps" | "cod_min";

/** Same bounds as the pricing_rates table: whole paisa, base up to Rs 100,000, COD fee up to 20%. */
export function rateProblem(r: RateEdit): RateProblem | null {
  const whole = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
  if (!whole(r.baseMinor, 10_000_000)) return "base";
  if (!whole(r.perExtraKgMinor, 10_000_000)) return "extra";
  if (!whole(r.codFeeBps, 2000)) return "cod_bps";
  if (!whole(r.codFeeMinMinor, 1_000_000)) return "cod_min";
  return null;
}

/** Percent change from the live price; null when there is no live price to compare. */
export function changePercent(liveMinor: number | null, draftMinor: number | null): number | null {
  if (liveMinor === null || draftMinor === null || liveMinor <= 0) return null;
  return Math.round(((draftMinor - liveMinor) / liveMinor) * 1000) / 10;
}

/** Changes of 20% or more either way are shown as a warning to the approving admin. */
export const BIG_CHANGE_PERCENT = 20;
export const isBigChange = (pct: number | null) =>
  pct !== null && Math.abs(pct) >= BIG_CHANGE_PERCENT;
