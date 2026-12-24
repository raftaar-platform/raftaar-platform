/**
 * Marketplace cart (T-562). One order = one shop at one hub = one parcel, cash on delivery.
 * Pure rules for the buyer's cart; the database checks everything again when the order is placed.
 *
 * Money: the buyer pays the item total plus the published delivery fee on delivery
 * (COD = items + delivery fee). No commission, prepaid or refunds here (founder decision first).
 */

export const CART_MAX_LINES = 10;
export const CART_MAX_QTY = 20;

export interface CartLine {
  readonly listing: string;
  readonly qty: number;
  readonly title: string;
  readonly priceMinor: number;
  /** Shop and hub city: an order can only hold items from one shop at one hub. */
  readonly shopKey: string;
}

export type AddResult =
  | { readonly ok: true; readonly lines: readonly CartLine[] }
  | { readonly ok: false; readonly reason: "other_shop" | "full" | "qty" };

/** Add or raise a line. Items from another shop are refused (the buyer chooses to empty first). */
export function addToCart(lines: readonly CartLine[], item: CartLine): AddResult {
  if (!Number.isInteger(item.qty) || item.qty < 1) return { ok: false, reason: "qty" };
  const first = lines[0];
  if (first && first.shopKey !== item.shopKey) return { ok: false, reason: "other_shop" };
  const existing = lines.find((l) => l.listing === item.listing);
  if (existing) {
    const qty = existing.qty + item.qty;
    if (qty > CART_MAX_QTY) return { ok: false, reason: "qty" };
    return {
      ok: true,
      lines: lines.map((l) => (l.listing === item.listing ? { ...item, qty } : l)),
    };
  }
  if (lines.length >= CART_MAX_LINES) return { ok: false, reason: "full" };
  if (item.qty > CART_MAX_QTY) return { ok: false, reason: "qty" };
  return { ok: true, lines: [...lines, item] };
}

/** Change a line's quantity; 0 removes it. Out-of-range quantities are clamped. */
export function setQty(lines: readonly CartLine[], listing: string, qty: number): CartLine[] {
  const q = Math.min(CART_MAX_QTY, Math.max(0, Math.floor(qty)));
  return lines.flatMap((l) => (l.listing !== listing ? [l] : q === 0 ? [] : [{ ...l, qty: q }]));
}

/** Item total in minor units (integer paisa). */
export function cartItemsMinor(lines: readonly CartLine[]): number {
  return lines.reduce((s, l) => s + l.priceMinor * l.qty, 0);
}

/** What the buyer pays on delivery: items plus the delivery fee. */
export function cartCodMinor(itemsMinor: number, deliveryFeeMinor: number): number {
  return itemsMinor + deliveryFeeMinor;
}

/** Read a stored cart defensively (anything malformed is dropped). */
export function parseCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const out: CartLine[] = [];
  for (const x of raw as unknown[]) {
    if (typeof x !== "object" || x === null) continue;
    const o = x as Record<string, unknown>;
    if (
      typeof o.listing === "string" &&
      typeof o.title === "string" &&
      typeof o.shopKey === "string" &&
      typeof o.qty === "number" &&
      Number.isInteger(o.qty) &&
      o.qty >= 1 &&
      o.qty <= CART_MAX_QTY &&
      typeof o.priceMinor === "number" &&
      Number.isInteger(o.priceMinor) &&
      o.priceMinor > 0
    ) {
      const line: CartLine = {
        listing: o.listing,
        qty: o.qty,
        title: o.title,
        priceMinor: o.priceMinor,
        shopKey: o.shopKey,
      };
      const r = addToCart(out, line);
      if (r.ok) out.splice(0, out.length, ...r.lines);
    }
  }
  return out;
}
