/**
 * Freelance rider cash limit and security deposits (ADR 0019, founder approved 7 Dec 2026).
 * Modelled on foodpanda's rising cash limit for new riders and on Leopards' refundable
 * franchise deposit. Amounts in PKR minor units. Pure functions, no I/O.
 */
import type { Money } from "./money.js";

const pkr = (rupees: number): Money => ({ amountMinor: Math.round(rupees * 100), currency: "PKR" });

export interface FreelanceLevel {
  readonly level: number;
  /** Delivered COD parcels needed to reach this level. */
  readonly minCodDeliveries: number;
  /** Most COD value the rider may hold at once (cash in hand plus COD on parcels out with him). */
  readonly cashLimit: Money;
  /** Most parcels out with the rider at once; null means no count cap. */
  readonly parcelCap: number | null;
}

export const FREELANCE_LEVELS: readonly FreelanceLevel[] = [
  { level: 1, minCodDeliveries: 0, cashLimit: pkr(3_000), parcelCap: 10 },
  { level: 2, minCodDeliveries: 50, cashLimit: pkr(5_000), parcelCap: null },
  { level: 3, minCodDeliveries: 150, cashLimit: pkr(10_000), parcelCap: null },
  { level: 4, minCodDeliveries: 300, cashLimit: pkr(15_000), parcelCap: null },
];

export const SECURITY_DEPOSITS = {
  /** Refundable deposit an outlet or hub partner pays (Leopards standard, major cities). */
  partner: pkr(100_000),
  /** Largest deposit a freelance rider may post to raise his cash limit. */
  riderMax: pkr(50_000),
} as const;

/**
 * The level a freelance rider is at. A rider with a COD shortage in the last 90 days is held at
 * level 1 until it clears.
 */
export function freelanceLevel(codDeliveries: number, recentShortage: boolean): FreelanceLevel {
  if (!Number.isInteger(codDeliveries) || codDeliveries < 0)
    throw new Error("deliveries must be a whole number >= 0");
  const first = FREELANCE_LEVELS[0] as FreelanceLevel;
  if (recentShortage) return first;
  let at = first;
  for (const l of FREELANCE_LEVELS) if (codDeliveries >= l.minCodDeliveries) at = l;
  return at;
}

/** The rider's limits: the level's limit, or his own deposit (capped) if that is higher. */
export function freelanceLimits(
  codDeliveries: number,
  recentShortage: boolean,
  depositHeld: Money,
): { readonly cashLimit: Money; readonly parcelCap: number | null; readonly level: number } {
  if (depositHeld.amountMinor < 0) throw new Error("deposit must be >= 0");
  const l = freelanceLevel(codDeliveries, recentShortage);
  const deposit = Math.min(depositHeld.amountMinor, SECURITY_DEPOSITS.riderMax.amountMinor);
  const cash = Math.max(l.cashLimit.amountMinor, deposit);
  return {
    level: l.level,
    cashLimit: { amountMinor: cash, currency: "PKR" },
    // A deposit shows the rider is backed, so the first-level parcel cap no longer applies.
    parcelCap: deposit > 0 ? null : l.parcelCap,
  };
}

/** True when giving this parcel keeps the rider within his cash limit and parcel cap. */
export function canGiveParcel(
  limits: { readonly cashLimit: Money; readonly parcelCap: number | null },
  exposureMinor: number,
  parcelsOut: number,
  parcelCodMinor: number,
): "OK" | "RIDER_COD_OVER_LIMIT" | "RIDER_PARCEL_CAP" {
  if (limits.parcelCap !== null && parcelsOut + 1 > limits.parcelCap) return "RIDER_PARCEL_CAP";
  if (exposureMinor + parcelCodMinor > limits.cashLimit.amountMinor) return "RIDER_COD_OVER_LIMIT";
  return "OK";
}
