/**
 * Rider cash-in-hand limits (BR-02). COD collected by a rider must be deposited at the
 * hub before the rider can take more cash-on-delivery parcels.
 */
import { compare, type CurrencyCode, type Money } from "./money.js";

export interface CashLimits {
  readonly warnAt: Money;
  readonly lockAt: Money;
}

/** Default limits per currency, in minor units. Admin panel may override per city. */
export const DEFAULT_CASH_LIMITS: Partial<Record<CurrencyCode, CashLimits>> = {
  PKR: {
    warnAt: { amountMinor: 25_000_00, currency: "PKR" },
    lockAt: { amountMinor: 30_000_00, currency: "PKR" },
  },
};

export type CashStatus = "OK" | "WARN" | "LOCKED";

export function riderCashStatus(cashInHand: Money, limits?: CashLimits): CashStatus {
  const l = limits ?? DEFAULT_CASH_LIMITS[cashInHand.currency];
  if (!l) throw new Error(`No cash limits configured for ${cashInHand.currency}`);
  if (compare(cashInHand, l.lockAt) >= 0) return "LOCKED";
  if (compare(cashInHand, l.warnAt) >= 0) return "WARN";
  return "OK";
}

/** BR-02: a locked rider gets no cash-on-delivery jobs until cash is deposited. */
export function canTakeCodJob(cashInHand: Money, limits?: CashLimits): boolean {
  return riderCashStatus(cashInHand, limits) !== "LOCKED";
}
