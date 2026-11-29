/**
 * FL-33 Home pickup dispatch: who sees a job, in what order, and what price is valid.
 *
 * Pure rules only. The atomic "first accept wins" lock lives in the database
 * (a single conditional UPDATE), because only the database can settle a race.
 */
import { compare, money, percentOf, type Money } from "./money.js";
import { riderCashStatus } from "./rider-wallet.js";

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres (haversine). */
export function distanceM(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Admin-editable settings (defaults from FL-33). */
export interface DispatchConfig {
  readonly radiusStepsM: readonly number[];
  readonly nearestFirstRounds: number;
  readonly roundSeconds: number;
  readonly maxLocationAgeSeconds: number;
  readonly maxOpenJobs: number;
  readonly offerFloorBps: number;
  readonly offerCapBps: number;
}

export const DEFAULT_DISPATCH_CONFIG: DispatchConfig = {
  radiusStepsM: [3_000, 5_000, 8_000],
  nearestFirstRounds: 3,
  roundSeconds: 30,
  maxLocationAgeSeconds: 120,
  maxOpenJobs: 3,
  offerFloorBps: 7_000, // 70% of the official rate
  offerCapBps: 20_000, // 200% of the official rate
};

export type Vehicle = "motorcycle" | "bicycle" | "car" | "van" | "public_transport" | "on_foot";

/** Heaviest parcel each vehicle may carry, in grams. */
export const VEHICLE_MAX_GRAMS: Readonly<Record<Vehicle, number>> = {
  on_foot: 5_000,
  bicycle: 10_000,
  public_transport: 10_000,
  motorcycle: 25_000,
  car: 60_000,
  van: 100_000,
};

export interface RiderCandidate {
  readonly riderId: string;
  readonly online: boolean;
  readonly active: boolean;
  readonly location: GeoPoint;
  readonly locationAgeSeconds: number;
  readonly openJobs: number;
  readonly vehicle: Vehicle;
  readonly cashInHand: Money;
}

export interface PickupJob {
  readonly pickup: GeoPoint;
  readonly weightGrams: number;
  readonly hasCod: boolean;
}

export type IneligibleReason =
  | "OFFLINE"
  | "INACTIVE"
  | "STALE_LOCATION"
  | "TOO_FAR"
  | "AT_CAPACITY"
  | "VEHICLE_TOO_SMALL"
  | "WALLET_LOCKED";

export type Eligibility =
  | { readonly eligible: true; readonly distanceM: number }
  | { readonly eligible: false; readonly reason: IneligibleReason };

export function checkEligibility(
  rider: RiderCandidate,
  job: PickupJob,
  radiusM: number,
  cfg: DispatchConfig = DEFAULT_DISPATCH_CONFIG,
): Eligibility {
  if (!rider.active) return { eligible: false, reason: "INACTIVE" };
  if (!rider.online) return { eligible: false, reason: "OFFLINE" };
  if (rider.locationAgeSeconds > cfg.maxLocationAgeSeconds) {
    return { eligible: false, reason: "STALE_LOCATION" };
  }
  if (rider.openJobs >= cfg.maxOpenJobs) return { eligible: false, reason: "AT_CAPACITY" };
  if (job.weightGrams > VEHICLE_MAX_GRAMS[rider.vehicle]) {
    return { eligible: false, reason: "VEHICLE_TOO_SMALL" };
  }
  if (job.hasCod && riderCashStatus(rider.cashInHand) === "LOCKED") {
    return { eligible: false, reason: "WALLET_LOCKED" };
  }
  const d = distanceM(rider.location, job.pickup);
  if (d > radiusM) return { eligible: false, reason: "TOO_FAR" };
  return { eligible: true, distanceM: d };
}

/** Eligible riders within the radius, nearest first (ties broken by fewer open jobs). */
export function rankRiders(
  riders: readonly RiderCandidate[],
  job: PickupJob,
  radiusM: number,
  cfg: DispatchConfig = DEFAULT_DISPATCH_CONFIG,
): { riderId: string; distanceM: number }[] {
  return riders
    .map((r) => ({ r, e: checkEligibility(r, job, radiusM, cfg) }))
    .filter(
      (x): x is { r: RiderCandidate; e: { eligible: true; distanceM: number } } => x.e.eligible,
    )
    .sort((a, b) => a.e.distanceM - b.e.distanceM || a.r.openJobs - b.r.openJobs)
    .map((x) => ({ riderId: x.r.riderId, distanceM: Math.round(x.e.distanceM) }));
}

export type PricingMode = "OFFICIAL" | "CUSTOMER_OFFER";

/** One step of the offer schedule: who is shown the job, for how long. */
export interface OfferWave {
  readonly radiusM: number;
  readonly riderIds: readonly string[];
  readonly exclusive: boolean;
  readonly seconds: number;
}

/**
 * Build the sequence of offer waves for a job.
 * OFFICIAL: nearest rider alone (exclusive) for each of the first N rounds, then a
 * broadcast to everyone eligible; repeated at each wider radius.
 * CUSTOMER_OFFER: broadcast at each radius (any rider may accept the offer).
 * Riders already offered at a smaller radius are not offered again exclusively.
 */
export function planOfferWaves(
  riders: readonly RiderCandidate[],
  job: PickupJob,
  mode: PricingMode,
  cfg: DispatchConfig = DEFAULT_DISPATCH_CONFIG,
): OfferWave[] {
  const waves: OfferWave[] = [];
  const offeredAlone = new Set<string>();
  const broadcastSeconds = cfg.roundSeconds * 4;

  for (const radiusM of cfg.radiusStepsM) {
    const ranked = rankRiders(riders, job, radiusM, cfg);
    if (ranked.length === 0) continue;

    if (mode === "OFFICIAL") {
      const fresh = ranked.filter((r) => !offeredAlone.has(r.riderId));
      for (const r of fresh.slice(0, cfg.nearestFirstRounds)) {
        offeredAlone.add(r.riderId);
        waves.push({ radiusM, riderIds: [r.riderId], exclusive: true, seconds: cfg.roundSeconds });
      }
    }
    waves.push({
      radiusM,
      riderIds: ranked.map((r) => r.riderId),
      exclusive: false,
      seconds: broadcastSeconds,
    });
  }
  return waves;
}

export type OfferCheck =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "BELOW_FLOOR" | "ABOVE_CAP";
      readonly min: Money;
      readonly max: Money;
    };

/** Validate a requester's own price against the official rate. */
export function checkCustomerOffer(
  offer: Money,
  officialRate: Money,
  cfg: DispatchConfig = DEFAULT_DISPATCH_CONFIG,
): OfferCheck {
  const min = percentOf(officialRate, cfg.offerFloorBps);
  const max = percentOf(officialRate, cfg.offerCapBps);
  if (compare(offer, min) < 0) return { ok: false, code: "BELOW_FLOOR", min, max };
  if (compare(offer, max) > 0) return { ok: false, code: "ABOVE_CAP", min, max };
  return { ok: true };
}

/** What the rider takes home after Raftaar's commission (shown before accepting). */
export function riderEarning(price: Money, commissionBps: number): Money {
  const commission = percentOf(price, commissionBps);
  return money(price.amountMinor - commission.amountMinor, price.currency);
}
