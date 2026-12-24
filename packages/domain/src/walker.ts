/**
 * Walking couriers (T-577 slice 1, ADR 0046): nearby residents carry small local orders on foot.
 * Pure rules only; the database checks the same limits again when job offers arrive (later slice).
 * - A walker picks a radius around home: 500 m to 3 km.
 * - A job fits when the pickup AND the drop are both inside that radius, the walk from pickup to
 *   drop is at most WALKER.maxWalkM, and the parcel is at most WALKER.maxWeightG.
 * - Only during the walker's own hours (Pakistan time); a window ending at 24 means midnight.
 */
import { distanceM, type GeoPoint } from "./dispatch.js";

export const WALKER = {
  minRadiusM: 500,
  maxRadiusM: 3000,
  radiusChoicesM: [500, 1000, 1500, 2000, 3000] as const,
  maxWeightG: 5000,
  maxWalkM: 3000,
  /** Straight line x 1.25: lanes and bazaars are rarely straight. */
  walkFactor: 1.25,
} as const;

export interface WalkerProfile {
  readonly home: GeoPoint;
  readonly radiusM: number;
  /** Hours in Pakistan time, 0–23 start and 1–24 end, start < end. */
  readonly fromHour: number;
  readonly toHour: number;
}

export interface WalkerJob {
  readonly pickup: GeoPoint;
  readonly drop: GeoPoint;
  readonly weightG: number;
}

export type WalkerFit =
  | { readonly ok: true; readonly walkM: number }
  | {
      readonly ok: false;
      readonly code:
        | "BAD_RADIUS"
        | "TOO_HEAVY"
        | "PICKUP_OUTSIDE"
        | "DROP_OUTSIDE"
        | "WALK_TOO_LONG"
        | "OFF_HOURS";
    };

export const validRadius = (m: number): boolean =>
  Number.isInteger(m) && m >= WALKER.minRadiusM && m <= WALKER.maxRadiusM;

export const validHours = (from: number, to: number): boolean =>
  Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= 24 && from < to;

/** Walking distance estimate between two points, rounded up to the metre. */
export const walkDistanceM = (a: GeoPoint, b: GeoPoint): number =>
  Math.ceil(distanceM(a, b) * WALKER.walkFactor);

/** Hour of the day in Pakistan (UTC+5, no daylight saving) for a moment in time. */
export const pkHour = (at: Date): number => (at.getUTCHours() + 5) % 24;

/** Can this walker take this job at this moment? Checks run cheapest first. */
export function walkerJobFit(w: WalkerProfile, job: WalkerJob, at: Date): WalkerFit {
  if (!validRadius(w.radiusM) || !validHours(w.fromHour, w.toHour))
    return { ok: false, code: "BAD_RADIUS" };
  if (!(job.weightG > 0) || job.weightG > WALKER.maxWeightG)
    return { ok: false, code: "TOO_HEAVY" };
  const h = pkHour(at);
  if (h < w.fromHour || h >= w.toHour) return { ok: false, code: "OFF_HOURS" };
  if (distanceM(w.home, job.pickup) > w.radiusM) return { ok: false, code: "PICKUP_OUTSIDE" };
  if (distanceM(w.home, job.drop) > w.radiusM) return { ok: false, code: "DROP_OUTSIDE" };
  const walkM = walkDistanceM(job.pickup, job.drop);
  if (walkM > WALKER.maxWalkM) return { ok: false, code: "WALK_TOO_LONG" };
  return { ok: true, walkM };
}
