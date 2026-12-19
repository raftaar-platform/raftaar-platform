/**
 * On-demand local delivery (T-148, FL-29; founder decisions 19 Dec 2026, ADR 0030).
 * A shop asks for a rider now; the parcel goes straight from the shop to the buyer in the same city.
 * - Price before tax: Rs 150 covers the first 3 km, then Rs 30 for every started km, up to 15 km.
 * - Distance: straight line x 1.3 (road factor), rounded up to the metre.
 * - Rider keeps 80% of the fee (Raftaar 20%).
 * - Offers: the 3 nearest free riders within 5 km of the shop at once, 45 seconds; then the next 3.
 */
import { distanceM, type GeoPoint } from "./dispatch.js";
import { money, type Money, percentOf } from "./money.js";

export const LOCAL = {
  baseMinor: 150_00,
  baseKm: 3,
  perKmMinor: 30_00,
  maxKm: 15,
  roadFactor: 1.3,
  riderShareBps: 8000,
  offerRadiusM: 5000,
  ridersPerWave: 3,
  offerSeconds: 45,
  searchMinutes: 10,
} as const;

export function roadDistanceM(from: GeoPoint, to: GeoPoint): number {
  return Math.ceil(distanceM(from, to) * LOCAL.roadFactor);
}

export type LocalQuote =
  | {
      readonly ok: true;
      readonly distanceM: number;
      readonly fee: Money;
      readonly riderEarning: Money;
    }
  | { readonly ok: false; readonly code: "TOO_FAR" | "TOO_CLOSE" };

export function quoteLocal(from: GeoPoint, to: GeoPoint): LocalQuote {
  const d = roadDistanceM(from, to);
  if (d < 100) return { ok: false, code: "TOO_CLOSE" };
  if (d > LOCAL.maxKm * 1000) return { ok: false, code: "TOO_FAR" };
  const extraKm = Math.max(0, Math.ceil((d - LOCAL.baseKm * 1000) / 1000));
  const fee = money(LOCAL.baseMinor + extraKm * LOCAL.perKmMinor, "PKR");
  return { ok: true, distanceM: d, fee, riderEarning: percentOf(fee, LOCAL.riderShareBps) };
}
