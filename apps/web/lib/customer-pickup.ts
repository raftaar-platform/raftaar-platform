/** Home pickup for ordinary customers (T-122, ADR 0014). Pure helpers; the database checks it all again. */

export type SendError =
  | "sender"
  | "pickup_address"
  | "receiver"
  | "city"
  | "weight"
  | "date"
  | "cutoff"
  | "too_many"
  | "area"
  | "no_rates"
  | "signin"
  | "failed";

export const SLOTS = ["morning", "afternoon", "evening"] as const;
export type Slot = (typeof SLOTS)[number];
export const isSlot = (v: unknown): v is Slot => SLOTS.includes(v as Slot);

export function sendErrorFrom(message: string | null | undefined): SendError {
  const m = message ?? "";
  if (m.includes("SIGN_IN_REQUIRED")) return "signin";
  if (m.includes("SENDER_REQUIRED")) return "sender";
  if (m.includes("PICKUP_ADDRESS_REQUIRED")) return "pickup_address";
  if (m.includes("RECEIVER_REQUIRED")) return "receiver";
  if (m.includes("UNKNOWN_CITY")) return "city";
  if (m.includes("WEIGHT_OUT_OF_RANGE")) return "weight";
  if (m.includes("SAME_DAY_CUTOFF")) return "cutoff";
  if (m.includes("BAD_DATE") || m.includes("BAD_SLOT")) return "date";
  if (m.includes("TOO_MANY_OPEN_BOOKINGS")) return "too_many";
  if (m.includes("AREA_NOT_SERVED")) return "area";
  if (m.includes("NO_ACTIVE_PRICING") || m.includes("NO_RATE")) return "no_rates";
  return "failed";
}

/** Pickup days the customer may choose: today (before noon, Pakistan time) to 7 days ahead. */
export function pickupDates(nowUtc: Date): string[] {
  const pk = new Date(nowUtc.getTime() + 5 * 3600 * 1000);
  const start = pk.getUTCHours() < 12 ? 0 : 1;
  const out: string[] = [];
  for (let i = start; i <= 7; i++) {
    const d = new Date(Date.UTC(pk.getUTCFullYear(), pk.getUTCMonth(), pk.getUTCDate() + i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export interface CustomerBooking {
  readonly awb: string;
  readonly state: string;
  readonly receiverName: string;
  readonly receiverCity: string;
  readonly totalMinor: number;
  readonly paid: boolean;
  readonly pickupRef: string | null;
  readonly pickupDate: string | null;
  readonly slot: string | null;
}

export function parseBookings(data: unknown): CustomerBooking[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    if (typeof o.awb !== "string") return [];
    return [
      {
        awb: o.awb,
        state: String(o.state ?? ""),
        receiverName: String(o.receiver_name ?? ""),
        receiverCity: String(o.receiver_city ?? ""),
        totalMinor: Number(o.total_minor ?? 0),
        paid: o.paid === true,
        pickupRef: typeof o.pickup_ref === "string" ? o.pickup_ref : null,
        pickupDate: typeof o.pickup_date === "string" ? o.pickup_date : null,
        slot: typeof o.slot === "string" ? o.slot : null,
      },
    ];
  });
}
