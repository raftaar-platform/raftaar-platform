/** What a booking screen needs before it opens (T-054, T-055): one loader for both screens. */
import type { supabaseServer } from "../supabase/server";

type Client = Awaited<ReturnType<typeof supabaseServer>>;

export interface BookingContext {
  readonly seller: string | null;
  readonly pickupCity: string | null;
  readonly canBook: boolean;
  readonly codLimitMinor: number;
  readonly ratesActive: boolean;
}

export type BookingGate = "no_seller" | "in_review" | "no_rates" | "open";

/** Reads my_booking_context(); anything missing means closed. */
export function parseBookingContext(v: unknown): BookingContext {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" ? x : null);
  return {
    seller: str(o.seller),
    pickupCity: str(o.pickup_city),
    canBook: o.can_book === true,
    codLimitMinor: Number.isFinite(Number(o.cod_limit_minor)) ? Number(o.cod_limit_minor) : 0,
    ratesActive: o.rates_active === true,
  };
}

export function gateFor(c: BookingContext): BookingGate {
  if (!c.seller) return "no_seller";
  if (!c.canBook) return "in_review";
  if (!c.ratesActive) return "no_rates";
  return "open";
}

export async function loadBookingContext(supabase: Client): Promise<BookingContext> {
  const { data } = await supabase.rpc("my_booking_context");
  return parseBookingContext(data);
}
