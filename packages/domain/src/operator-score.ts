/**
 * Bus operator score (T-134, FL-13). Pure. 0–100 from what our hubs saw on arrival:
 *   seal problems weigh 40, missing parcels 40, late arrivals 20 (rates over the period).
 * Late = arrived more than `GRACE_HOURS` after planned transit time. Fewer than MIN_TRIPS trips
 * gives no score yet ("new"), so one bad day does not brand a new operator.
 */
export const GRACE_HOURS = 2;
export const MIN_TRIPS = 3;

export interface OperatorCounts {
  /** Manifests that arrived (all their crates received). */
  readonly trips: number;
  readonly lateTrips: number;
  readonly cratesReceived: number;
  readonly sealProblems: number;
  readonly parcelsExpected: number;
  readonly parcelsMissing: number;
}

export type OperatorBand = "new" | "good" | "watch" | "poor";

export interface OperatorScore {
  readonly score: number | null;
  readonly band: OperatorBand;
}

const rate = (bad: number, total: number) =>
  total > 0 ? Math.min(1, Math.max(0, bad / total)) : 0;

export function operatorScore(c: OperatorCounts): OperatorScore {
  if (c.trips < MIN_TRIPS) return { score: null, band: "new" };
  const raw =
    100 -
    40 * rate(c.sealProblems, c.cratesReceived) -
    40 * rate(c.parcelsMissing, c.parcelsExpected) -
    20 * rate(c.lateTrips, c.trips);
  const score = Math.round(Math.max(0, Math.min(100, raw)));
  return { score, band: score >= 90 ? "good" : score >= 75 ? "watch" : "poor" };
}

/** Late when the trip took longer than planned plus the grace period. */
export function isLateTrip(lockedAt: Date, arrivedAt: Date, plannedHours: number): boolean {
  const hours = (arrivedAt.getTime() - lockedAt.getTime()) / 3_600_000;
  return hours > plannedHours + GRACE_HOURS;
}
