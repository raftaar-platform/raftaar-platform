/**
 * Partner pay and commission (ADR 0015, founder approved 7 Dec 2026). Benchmarked on
 * foodpanda rider pay and TCS / Leopards / M&P franchise terms. Amounts in PKR minor units.
 * These are the defaults; an admin setting may override them later. Pure functions, no I/O.
 */
import type { Money } from "./money.js";

const pkr = (rupees: number): Money => ({ amountMinor: Math.round(rupees * 100), currency: "PKR" });

export const PARTNER_TERMS = {
  /** Freelance rider, paid per completed stop (pickup or delivery), by distance. Weekly payout. */
  freelanceRider: {
    baseStop: pkr(80),
    baseKm: 3,
    perExtraKm: pkr(12),
    failedAttempt: pkr(30),
    payout: "weekly",
  },
  /** Permanent rider, after a 3-month probation: provincial minimum wage + per-parcel commission. */
  permanentRider: {
    probationMonths: 3,
    basicSalaryByProvince: { punjab: pkr(40_000), sindh: pkr(43_000) } as Record<string, Money>,
    perParcel: pkr(20),
  },
  /** Outlet / counter franchise: share of the delivery fee (before tax) booked at the outlet. */
  outlet: {
    commissionBps: 1_200,
    perCodHandover: pkr(20),
    onboardingFee: { majorCity: pkr(50_000), smallerCity: pkr(25_000) },
  },
  /** Hub partner: flat handling fee per parcel received and dispatched; review after 3 months. */
  hub: { perParcelHandled: pkr(15), reviewAfterMonths: 3 },
} as const;

/** Freelance rider pay for one completed stop. Distance is rounded up to whole km. */
export function freelanceStopPay(distanceKm: number, completed = true): Money {
  const t = PARTNER_TERMS.freelanceRider;
  if (!Number.isFinite(distanceKm) || distanceKm < 0) throw new Error("distance must be >= 0");
  if (!completed) return t.failedAttempt;
  const extra = Math.max(0, Math.ceil(distanceKm) - t.baseKm);
  return pkr((t.baseStop.amountMinor + extra * t.perExtraKm.amountMinor) / 100);
}

/** Outlet commission on a delivery fee (minor units, excluding tax). Rounded down to the paisa. */
export function outletCommission(deliveryFeeExTax: Money): Money {
  if (deliveryFeeExTax.amountMinor < 0) throw new Error("fee must be >= 0");
  return {
    amountMinor: Math.floor(
      (deliveryFeeExTax.amountMinor * PARTNER_TERMS.outlet.commissionBps) / 10_000,
    ),
    currency: deliveryFeeExTax.currency,
  };
}

/** Permanent rider monthly gross before deductions: basic + commission per completed parcel. */
export function permanentRiderGross(province: string, parcels: number): Money {
  const t = PARTNER_TERMS.permanentRider;
  const basic = t.basicSalaryByProvince[province.toLowerCase()];
  if (!basic) throw new Error(`No basic salary set for ${province}`);
  if (!Number.isInteger(parcels) || parcels < 0)
    throw new Error("parcels must be a whole number >= 0");
  return { amountMinor: basic.amountMinor + parcels * t.perParcel.amountMinor, currency: "PKR" };
}
