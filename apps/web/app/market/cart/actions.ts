"use server";

import { createClient } from "@supabase/supabase-js";
import { checkoutError, type CheckoutError } from "../../../lib/market/cart-text";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";
import { isUuid } from "../../../lib/shared/format";

/** One cart line as sent to the database: listing id and quantity only (prices come from the DB). */
export interface CartLineInput {
  readonly listing: string;
  readonly qty: number;
}

export type QuoteResult =
  | {
      readonly ok: true;
      readonly items_minor: number;
      readonly delivery_fee_minor: number;
      readonly cod_minor: number;
      readonly same_city: boolean;
    }
  | { readonly ok: false; readonly error: CheckoutError };

export type OrderResult =
  | { readonly ok: true; readonly ref: string; readonly awb: string; readonly cod_minor: number }
  | { readonly ok: false; readonly error: CheckoutError };

function clean(lines: readonly CartLineInput[]): CartLineInput[] | null {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 10) return null;
  const out: CartLineInput[] = [];
  for (const l of lines) {
    if (!isUuid(l?.listing) || !Number.isInteger(l?.qty) || l.qty < 1 || l.qty > 20) return null;
    out.push({ listing: l.listing, qty: l.qty });
  }
  return out;
}

function client() {
  return createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
}

/** T-562: price the cart for a city (items + published delivery fee). No stock is held. */
export async function quoteCart(lines: CartLineInput[], city: string): Promise<QuoteResult> {
  const c = clean(lines);
  if (!c) return { ok: false, error: "LINES" };
  if (!isUuid(city)) return { ok: false, error: "CITY" };
  try {
    const { data, error } = await client().rpc("market_quote", { p_lines: c, p_city: city });
    if (error || !data) return { ok: false, error: "UNAVAILABLE" };
    const d = data as Record<string, unknown>;
    if (d.ok !== true) return { ok: false, error: checkoutError(d.error) };
    return {
      ok: true,
      items_minor: Number(d.items_minor),
      delivery_fee_minor: Number(d.delivery_fee_minor),
      cod_minor: Number(d.cod_minor),
      same_city: d.same_city === true,
    };
  } catch {
    return { ok: false, error: "UNAVAILABLE" };
  }
}

/**
 * T-562: place a cash-on-delivery order. The database books the parcel with the existing rules
 * and holds the stock at the hub; `key` makes a retry return the same order.
 */
export async function placeOrder(input: {
  lines: CartLineInput[];
  city: string;
  name: string;
  phone: string;
  address: string;
  key: string;
}): Promise<OrderResult> {
  const c = clean(input.lines);
  if (!c) return { ok: false, error: "LINES" };
  if (!isUuid(input.city)) return { ok: false, error: "CITY" };
  if (typeof input.key !== "string" || !/^[A-Za-z0-9-]{8,60}$/.test(input.key)) {
    return { ok: false, error: "KEY" };
  }
  const name = String(input.name ?? "").trim();
  const address = String(input.address ?? "").trim();
  if (name.length < 2 || name.length > 80) return { ok: false, error: "NAME" };
  if (address.length < 8 || address.length > 300) return { ok: false, error: "ADDRESS" };
  try {
    const { data, error } = await client().rpc("market_place_order", {
      p_lines: c,
      p_name: name,
      p_phone: String(input.phone ?? ""),
      p_address: address,
      p_city: input.city,
      p_key: input.key,
    });
    if (error || !data) return { ok: false, error: "UNAVAILABLE" };
    const d = data as Record<string, unknown>;
    if (d.ok !== true || typeof d.ref !== "string" || typeof d.awb !== "string") {
      return { ok: false, error: checkoutError(d.error) };
    }
    return { ok: true, ref: d.ref, awb: d.awb, cod_minor: Number(d.cod_minor) };
  } catch {
    return { ok: false, error: "UNAVAILABLE" };
  }
}
