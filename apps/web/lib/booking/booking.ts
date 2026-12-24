/**
 * Seller booking helpers (T-054, FL-04). Pure: no network, so every rule here is unit tested.
 * The database repeats every check; these exist so the form can explain problems early.
 */

export type ServiceType = "intra_city" | "inter_city";

/** Same city is intra-city, otherwise inter-city (the database decides the same way). */
export const serviceFor = (receiverCity: string, pickupCity: string | null): ServiceType =>
  pickupCity && receiverCity === pickupCity ? "intra_city" : "inter_city";

/** "1.25" kg typed by a person -> 1250 g. Null when empty, not a number, or out of range. */
export function kgToGrams(v: unknown): number | null {
  const s = String(v ?? "")
    .trim()
    .replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(s)) return null;
  const g = Math.round(Number(s) * 1000);
  return g >= 1 && g <= 100_000 ? g : null;
}

/** Whole rupees typed by a person -> paisa; empty means 0. Null when not a whole number. */
export function rupeesToMinor(v: unknown): number | null {
  const s = String(v ?? "")
    .trim()
    .replace(/,/g, "");
  if (s === "") return 0;
  if (!/^\d{1,8}$/.test(s)) return null;
  return Number(s) * 100;
}

export type BookingError =
  | "name"
  | "phone"
  | "address"
  | "city"
  | "weight"
  | "amount"
  | "cod_limit"
  | "not_approved"
  | "no_rates"
  | "failed";

/** Turns a database error message into one of the form's messages. */
export function bookingErrorFrom(message: string): BookingError {
  if (message.startsWith("COD_OVER_LIMIT")) return "cod_limit";
  if (message.includes("SELLER_NOT_APPROVED") || message.includes("CHOOSE_SELLER"))
    return "not_approved";
  if (message.includes("NO_ACTIVE_PRICING") || message.includes("NO_RATE")) return "no_rates";
  if (message.includes("receiver_phone")) return "phone";
  if (message.includes("receiver_address")) return "address";
  if (message.includes("receiver_name")) return "name";
  if (message.includes("WEIGHT_OUT_OF_RANGE")) return "weight";
  if (message.includes("UNKNOWN_CITY") || message.includes("INTERNATIONAL")) return "city";
  if (message.includes("AMOUNT_NEGATIVE")) return "amount";
  return "failed";
}

/** The COD limit from a COD_OVER_LIMIT:<paisa> message, for the error text. */
export function codLimitFrom(message: string): number | null {
  const m = /^COD_OVER_LIMIT:(\d+)$/.exec(message);
  return m?.[1] ? Number(m[1]) : null;
}

export interface QuoteView {
  readonly deliveryMinor: number;
  readonly codFeeMinor: number;
  readonly insuranceMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
}

/** Reads the quote_price() result; anything missing counts as 0. */
export function quoteView(q: unknown): QuoteView {
  const o = (q && typeof q === "object" ? q : {}) as Record<string, unknown>;
  const n = (k: string) => {
    const v = Number(o[k]);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  };
  return {
    deliveryMinor: n("delivery_fee_minor"),
    codFeeMinor: n("cod_fee_minor"),
    insuranceMinor: n("insurance_minor"),
    taxMinor: n("tax_minor"),
    totalMinor: n("total_minor"),
  };
}
