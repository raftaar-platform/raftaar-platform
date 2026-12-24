/**
 * Delivery promise (T-520, ADR 0037, founder decision 24 Dec 2026). Mirrors
 * private.delivery_promise_* in the database.
 *
 * Every seller parcel has a promised delivery date counted in working days (Monday to
 * Saturday) from the day it is picked up. If it is delivered more than one working day after
 * that date, the full delivery fee is credited back to the seller automatically and paid in
 * the next COD payout. No claim needed. Not credited when the delay came from the buyer or
 * the address (failed attempts with those reasons) or the parcel was put on hold.
 */
export type Service = "intra_city" | "inter_city" | "partner" | "on_demand";

/** Working days from pickup to the promised delivery date. Editable in the database. */
export const PROMISE_DAYS: Record<Service, number> = {
  on_demand: 0,
  intra_city: 1,
  inter_city: 3,
  partner: 4,
};

/** Grace after the promise before the fee comes back (founder: promised period + 1 day). */
export const GRACE_WORKING_DAYS = 1;

/** Failed-attempt reasons that are not our fault, so they stop the credit. */
export const NO_CREDIT_REASONS = [
  "buyer_unreachable",
  "buyer_refused",
  "buyer_rescheduled",
  "cash_not_ready",
  "address_not_found",
] as const;

/** Add working days (Sunday is off) to a YYYY-MM-DD date. */
export function addWorkingDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  let left = Math.max(0, Math.floor(days));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0) left -= 1;
  }
  // A promise never falls on a Sunday.
  while (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export const promiseDate = (pickedOn: string, service: Service): string =>
  addWorkingDays(pickedOn, PROMISE_DAYS[service]);

/** Last day of the grace period; delivered after this day means late. */
export const creditAfter = (promise: string): string => addWorkingDays(promise, GRACE_WORKING_DAYS);

export function lateCredit(input: {
  readonly service: Service;
  readonly pickedOn: string;
  readonly deliveredOn: string;
  readonly feeMinor: number;
  readonly failReasons: readonly string[];
  readonly wasOnHold: boolean;
}): { readonly promise: string; readonly late: boolean; readonly creditMinor: number } {
  const promise = promiseDate(input.pickedOn, input.service);
  const late = input.deliveredOn > creditAfter(promise);
  const excused =
    input.wasOnHold ||
    input.failReasons.some((r) => (NO_CREDIT_REASONS as readonly string[]).includes(r));
  return { promise, late, creditMinor: late && !excused ? Math.max(0, input.feeMinor) : 0 };
}
