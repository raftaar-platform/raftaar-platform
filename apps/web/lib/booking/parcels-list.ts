/** Seller parcel list and pickup requests (T-105). Pure helpers, tested. */
import { type ParcelState, PARCEL_STATES } from "@raftaar/domain";
import { IN_TRANSIT_STATES } from "../seller/seller-dashboard";

export const PAGE_SIZE = 50;

export const FILTERS = ["all", "ready", "moving", "delivered", "returns"] as const;
export type ParcelFilter = (typeof FILTERS)[number];

/** Which parcel states each filter tab shows. */
export const FILTER_STATES: Readonly<Record<ParcelFilter, readonly ParcelState[] | null>> = {
  all: null,
  ready: ["BOOKED", "CONFIRMED", "PICKUP_FAILED"],
  moving: IN_TRANSIT_STATES,
  delivered: ["DELIVERED"],
  returns: ["RTO_INITIATED", "RTO_DELIVERED", "ON_HOLD", "LOST_DAMAGED", "CANCELLED"],
};

export const asFilter = (v: unknown): ParcelFilter =>
  (FILTERS as readonly unknown[]).includes(v) ? (v as ParcelFilter) : "all";

/** Search text safe to put in a database filter: letters, digits, spaces; max 40 characters. */
export const cleanSearch = (v: unknown): string =>
  typeof v === "string"
    ? v
        .replace(/[^\p{L}\p{N} ]/gu, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 40)
    : "";

export const asPage = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
};

/** Parcels a seller can still ask us to collect. */
export const PICKUP_READY: readonly ParcelState[] = ["BOOKED", "CONFIRMED"];

export interface ParcelRow {
  readonly awb: string;
  readonly state: ParcelState;
  readonly receiverName: string;
  readonly city: string;
  readonly codMinor: number;
  readonly bookedAt: string;
  /** In a pickup request that is not cancelled. */
  readonly inPickup: boolean;
}

const isState = (v: unknown): v is ParcelState => (PARCEL_STATES as readonly unknown[]).includes(v);

export function parseParcelRows(rows: unknown, inPickup: ReadonlySet<string>): ParcelRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r: Record<string, unknown>) => {
    const city = r.cities as { name?: unknown } | null;
    if (typeof r.awb !== "string" || !isState(r.state)) return [];
    return [
      {
        awb: r.awb,
        state: r.state,
        receiverName: typeof r.receiver_name === "string" ? r.receiver_name : "",
        city: typeof city?.name === "string" ? city.name : "",
        codMinor: Number(r.cod_amount_minor) || 0,
        bookedAt: typeof r.created_at === "string" ? r.created_at : "",
        inPickup: inPickup.has(String(r.id ?? "")),
      },
    ];
  });
}

export const canRequestPickup = (p: ParcelRow) => PICKUP_READY.includes(p.state) && !p.inPickup;

export const SLOTS = ["morning", "afternoon", "evening"] as const;
export type Slot = (typeof SLOTS)[number];
export const isSlot = (v: unknown): v is Slot => (SLOTS as readonly unknown[]).includes(v);

/** Pakistan date and hour, whatever the server's own time zone. */
function pkParts(now: Date): { readonly ymd: string; readonly hour: number } {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return { ymd: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** The days a pickup can be asked for: today (until 12:00 PKT) and the next 7 days. Same rule as the database. */
export function pickupDates(now: Date = new Date()): string[] {
  const { ymd, hour } = pkParts(now);
  const base = new Date(`${ymd}T00:00:00Z`);
  const days = Array.from({ length: 8 }, (_, i) =>
    new Date(base.getTime() + i * 86_400_000).toISOString().slice(0, 10),
  );
  return hour < 12 ? days : days.slice(1);
}

export const isPickupDate = (v: unknown, now: Date = new Date()): v is string =>
  typeof v === "string" && pickupDates(now).includes(v);

/** "2026-12-03" → "Thu 3 Dec" (or Urdu weekday). */
export function dayLabel(ymd: string, lang: "en" | "ur"): string {
  return new Intl.DateTimeFormat(lang === "ur" ? "ur-PK" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${ymd}T00:00:00Z`));
}

/** Database error → message key. */
export type PickupError =
  "no_address" | "not_ready" | "already" | "date" | "cutoff" | "not_approved" | "cancel" | "failed";

export function pickupErrorFrom(message: string): PickupError {
  if (message.includes("NO_PICKUP_ADDRESS")) return "no_address";
  if (message.includes("PARCEL_NOT_READY") || message.includes("NO_PARCELS")) return "not_ready";
  if (message.includes("ALREADY_IN_PICKUP")) return "already";
  if (message.includes("SAME_DAY_CUTOFF")) return "cutoff";
  if (message.includes("BAD_DATE") || message.includes("BAD_SLOT")) return "date";
  if (message.includes("SELLER_NOT_APPROVED")) return "not_approved";
  if (message.includes("CANNOT_CANCEL")) return "cancel";
  return "failed";
}
