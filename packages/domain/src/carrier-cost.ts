/**
 * Carrier contracts (T-149, FL-31, ADR 0031): buses and trucks carry our crates hub to hub and
 * unload at our own hub near their terminal. Three ways we pay them:
 *  - MONTHLY_HOLD: a fixed monthly rent for a cargo hold on a bus (pro-rated by days in the month);
 *  - PER_BOX: a rate for each crate on a trip;
 *  - PER_TRIP: an amount agreed for one trip (e.g. an empty truck going that way).
 * Phase 1 records what we owe; paying it goes through finance later.
 */
export type ContractType = "MONTHLY_HOLD" | "PER_BOX" | "PER_TRIP";

export interface ContractTerms {
  readonly type: ContractType;
  readonly monthlyRentMinor: number | null;
  readonly boxRateMinor: number | null;
}

export type ContractProblem = "rent" | "box_rate" | "extra_terms";

export function contractProblem(c: ContractTerms): ContractProblem | null {
  const pos = (n: number | null) => n !== null && Number.isInteger(n) && n > 0 && n <= 100_000_000;
  if (c.type === "MONTHLY_HOLD") {
    if (!pos(c.monthlyRentMinor)) return "rent";
    if (c.boxRateMinor !== null) return "extra_terms";
  }
  if (c.type === "PER_BOX") {
    if (!pos(c.boxRateMinor)) return "box_rate";
    if (c.monthlyRentMinor !== null) return "extra_terms";
  }
  if (c.type === "PER_TRIP" && (c.monthlyRentMinor !== null || c.boxRateMinor !== null))
    return "extra_terms";
  return null;
}

/** Rent for the days a monthly contract was active in a month, rounded to the paisa. */
export function proratedRentMinor(
  rentMinor: number,
  activeDays: number,
  daysInMonth: number,
): number {
  if (activeDays <= 0 || daysInMonth <= 0) return 0;
  return Math.round((rentMinor * Math.min(activeDays, daysInMonth)) / daysInMonth);
}

export const tripCostMinor = (
  type: ContractType,
  boxes: number,
  boxRateMinor: number | null,
  tripMinor: number | null,
) =>
  type === "PER_BOX" ? boxes * (boxRateMinor ?? 0) : type === "PER_TRIP" ? (tripMinor ?? 0) : 0;

/**
 * What we still owe a carrier (T-155, ADR 0034): booked lines that are not held, minus payments
 * already posted or waiting for approval. Mirrors private.carrier_payable_minor().
 */
export function carrierPayableMinor(
  lines: readonly { readonly amountMinor: number; readonly held: boolean }[],
  payments: readonly { readonly amountMinor: number }[],
): number {
  const owed = lines.filter((l) => !l.held).reduce((s, l) => s + l.amountMinor, 0);
  return owed - payments.reduce((s, p) => s + p.amountMinor, 0);
}

/** Why a carrier payment cannot be recorded, or null. */
export function carrierPaymentProblem(
  amountMinor: number,
  payableMinor: number,
  reference: string,
): "amount" | "reference" | "more_than_owed" | null {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) return "amount";
  if (!/^[A-Za-z0-9/ -]{4,40}$/.test(reference)) return "reference";
  if (amountMinor > payableMinor) return "more_than_owed";
  return null;
}
