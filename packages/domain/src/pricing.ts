/**
 * Price quote (T-030). A TypeScript mirror of the database function private.quote, so
 * screens can show the same price offline and tests can pin it down. The database
 * remains the authority: the price is frozen there at booking. Rates come from the
 * active rule set (admins change them through a new version, maker-checker).
 *
 * Rules mirrored from SQL, unchanged:
 * - Most specific rate wins: exact route, then origin only or destination only, then any.
 * - A weight belongs to the slab where from < weight <= to (grams).
 * - Above the heaviest slab: that slab's base plus per-kg charge for each started kg.
 * - COD fee: percent of the amount collected, but never below the minimum; 0 if no COD.
 * - Insurance: percent of the declared value.
 * - Tax: percent of (delivery + COD fee + insurance). All percents use banker's rounding.
 * - Tier (T-095): only rates of the quote's tier are used. "walk_in" for customers without an
 *   account, "account" for approved sellers with a COD account (decided by the database).
 */
import { money, percentOf, type CurrencyCode, type Money } from "./money.js";

export type ServiceType = "intra_city" | "inter_city" | "partner" | "on_demand";

/** Price tier (T-095). Rates without a tier are walk-in rates. */
export type PricingTier = "walk_in" | "account";

export interface PricingRate {
  readonly service: ServiceType;
  readonly originCityId: string | null;
  readonly destinationCityId: string | null;
  readonly weightFromG: number;
  readonly weightToG: number;
  readonly baseMinor: number;
  readonly perExtraKgMinor: number;
  readonly codFeeBps: number;
  readonly codFeeMinMinor: number;
  readonly insuranceBps: number;
  readonly tier?: PricingTier;
}

export interface QuoteInput {
  readonly rates: readonly PricingRate[];
  readonly currency: CurrencyCode;
  readonly service: ServiceType;
  readonly originCityId: string;
  readonly destinationCityId: string;
  readonly weightG: number;
  readonly codMinor: number;
  readonly declaredMinor: number;
  /** Sum of the tax rules in force for the origin province, in basis points. */
  readonly taxBps: number;
  /** Defaults to walk-in, like the database. */
  readonly tier?: PricingTier;
}

export interface Quote {
  readonly deliveryFee: Money;
  readonly codFee: Money;
  readonly insurance: Money;
  readonly taxBps: number;
  readonly tax: Money;
  readonly total: Money;
  /** Extra kilograms charged above the heaviest slab (0 inside a slab). */
  readonly extraKg: number;
}

export class PricingError extends Error {
  override readonly name = "PricingError";
}

function specificity(r: PricingRate): number {
  return (r.originCityId === null ? 0 : 1) + (r.destinationCityId === null ? 0 : 1);
}

function routeMatches(r: PricingRate, input: QuoteInput): boolean {
  return (
    (r.tier ?? "walk_in") === (input.tier ?? "walk_in") &&
    r.service === input.service &&
    (r.originCityId === null || r.originCityId === input.originCityId) &&
    (r.destinationCityId === null || r.destinationCityId === input.destinationCityId)
  );
}

export function quote(input: QuoteInput): Quote {
  const { weightG, codMinor, declaredMinor, currency } = input;
  if (!Number.isSafeInteger(weightG) || weightG < 1) {
    throw new PricingError("Weight must be a whole number of grams, at least 1");
  }
  if (codMinor < 0 || declaredMinor < 0) throw new PricingError("Amounts cannot be negative");

  const candidates = input.rates.filter((r) => routeMatches(r, input));
  // Stable sort keeps the given order for ties, like a database row order.
  const inSlab = candidates
    .filter((r) => weightG > r.weightFromG && weightG <= r.weightToG)
    .sort((a, b) => specificity(b) - specificity(a));

  let rate = inSlab[0];
  let extraKg = 0;
  if (!rate) {
    const above = candidates
      .filter((r) => weightG > r.weightToG)
      .sort((a, b) => b.weightToG - a.weightToG || specificity(b) - specificity(a));
    rate = above[0];
    if (!rate) throw new PricingError(`No rate for ${input.service} at ${weightG} g`);
    extraKg = Math.ceil((weightG - rate.weightToG) / 1000);
  }

  const deliveryFee = money(rate.baseMinor + extraKg * rate.perExtraKgMinor, currency);
  const codPercent = percentOf(money(codMinor, currency), rate.codFeeBps).amountMinor;
  const codFee = money(codMinor > 0 ? Math.max(codPercent, rate.codFeeMinMinor) : 0, currency);
  const insurance = percentOf(money(declaredMinor, currency), rate.insuranceBps);
  const taxable = money(
    deliveryFee.amountMinor + codFee.amountMinor + insurance.amountMinor,
    currency,
  );
  const tax = percentOf(taxable, input.taxBps);
  return {
    deliveryFee,
    codFee,
    insurance,
    taxBps: input.taxBps,
    tax,
    total: money(taxable.amountMinor + tax.amountMinor, currency),
    extraKg,
  };
}
