/**
 * Expected delivery day shown to the buyer on /track (T-545, T-039 fix #3). Read-only: it
 * changes no parcel state, money or proof-of-delivery rule.
 *
 * - After pickup the parcel has a promised date (T-520, ADR 0037). Until that date passes we
 *   show it as the promise.
 * - Before pickup we estimate: a pickup booked before the 12:00 same-day cut-off (Pakistan
 *   time) is collected today, otherwise on the next working day; then the same promise days.
 * - Out for delivery means today. After a failed attempt, or once the promise has passed, the
 *   next try is the next working day.
 * - No day for finished, returned, lost, cancelled or on-hold parcels: we will not guess.
 * Working days are Monday to Saturday, as in the promise.
 */
import type { ParcelState } from "./parcel-state.js";
import { addWorkingDays, PROMISE_DAYS, type Service } from "./delivery-promise.js";

/** Same-day pickup cut-off, Pakistan time (matches SAME_DAY_CUTOFF in the database). */
export const PICKUP_CUTOFF_HOUR = 12;

export interface ExpectedInput {
  readonly state: ParcelState;
  readonly service: Service | null;
  /** Promised date (YYYY-MM-DD) from the server, set once picked up. */
  readonly promisedOn: string | null;
  /** Today's date in Pakistan (YYYY-MM-DD). */
  readonly today: string;
  /** Current hour in Pakistan (0–23). */
  readonly hour: number;
}

export interface Expected {
  /** "promise" = our promised date; "estimate" = our best estimate. */
  readonly kind: "promise" | "estimate";
  readonly day: string;
}

const NO_DAY: ReadonlySet<ParcelState> = new Set([
  "DELIVERED",
  "RTO_INITIATED",
  "RTO_DELIVERED",
  "LOST_DAMAGED",
  "CANCELLED",
  "ON_HOLD",
]);

const BEFORE_PICKUP: ReadonlySet<ParcelState> = new Set(["BOOKED", "CONFIRMED", "PICKUP_FAILED"]);

/** Today if it is a working day, else the next one. */
const workingDayFrom = (day: string): string => addWorkingDays(day, 0);

export function expectedDelivery(i: ExpectedInput): Expected | null {
  if (NO_DAY.has(i.state)) return null;
  if (i.state === "OUT_FOR_DELIVERY") return { kind: "estimate", day: workingDayFrom(i.today) };
  if (i.state === "ATTEMPT_FAILED") return { kind: "estimate", day: addWorkingDays(i.today, 1) };
  if (i.promisedOn) {
    if (i.promisedOn >= i.today) return { kind: "promise", day: i.promisedOn };
    return { kind: "estimate", day: addWorkingDays(i.today, 1) };
  }
  if (BEFORE_PICKUP.has(i.state) && i.service) {
    const todayOpen = workingDayFrom(i.today) === i.today && i.hour < PICKUP_CUTOFF_HOUR;
    const pickup = todayOpen ? i.today : addWorkingDays(i.today, 1);
    return { kind: "estimate", day: addWorkingDays(pickup, PROMISE_DAYS[i.service]) };
  }
  return null;
}

/** Today's date and hour in Pakistan for a moment in time. */
export function pkClock(at: Date): { readonly today: string; readonly hour: number } {
  const pk = new Date(at.getTime() + 5 * 60 * 60 * 1000); // PKT is UTC+5, no daylight saving
  return { today: pk.toISOString().slice(0, 10), hour: pk.getUTCHours() };
}
