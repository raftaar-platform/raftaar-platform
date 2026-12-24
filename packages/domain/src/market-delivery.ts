/**
 * Marketplace product page (T-561): when an order placed now should reach the buyer, and the
 * published delivery fee to show. Read-only estimate; it changes no parcel, money or promise rule.
 *
 * An order placed before the 12:00 dispatch cut-off (Pakistan time) on a working day leaves the
 * hub that day, otherwise on the next working day; then the delivery promise (T-520) applies:
 * same city 1 working day, other cities 3. Working days are Monday to Saturday.
 */
import { addWorkingDays, PROMISE_DAYS } from "./delivery-promise.js";

/** Hub dispatch cut-off for marketplace orders, Pakistan time (same as the pickup cut-off). */
export const MARKET_DISPATCH_CUTOFF_HOUR = 12;

/**
 * @param today Today's date in Pakistan (YYYY-MM-DD).
 * @param hour Current hour in Pakistan (0–23).
 * @param sameCity Whether the hub holding the stock is in the buyer's city.
 * @returns Expected delivery day (YYYY-MM-DD).
 */
export function marketExpectedDay(today: string, hour: number, sameCity: boolean): string {
  const openToday = addWorkingDays(today, 0) === today && hour < MARKET_DISPATCH_CUTOFF_HOUR;
  const dispatch = openToday ? today : addWorkingDays(today, 1);
  return addWorkingDays(dispatch, PROMISE_DAYS[sameCity ? "intra_city" : "inter_city"]);
}

/** Pakistan date and hour for a moment (Pakistan has no daylight saving: UTC+5). */
export function pakistanNow(at: Date): { today: string; hour: number } {
  const pk = new Date(at.getTime() + 5 * 3600 * 1000);
  return { today: pk.toISOString().slice(0, 10), hour: pk.getUTCHours() };
}
