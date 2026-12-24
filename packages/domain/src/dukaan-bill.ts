/**
 * Dukaan OS bills (T-571, ADR 0045): pure money rules for a shop's own sale bills and returns.
 * The shop's own book-keeping — never Raftaar money, never the money ledger.
 *
 * Amounts are integer paisa. Quantities are in the item's base unit with at most 3 decimals.
 * Rounding (stated once, used by the phone and the sync RPC alike): every division is rounded
 * half away from zero to a whole paisa (PostgreSQL `round(numeric)`); all values here are
 * non-negative, so that is "half up".
 *
 *  line gross   = round(qty × unit price)
 *  line amount  = line gross − line discount            (discount ≤ gross)
 *  subtotal     = Σ line amounts
 *  total        = subtotal − bill discount              (bill discount ≤ subtotal)
 *
 * Returns (credit notes) refund by quantity. For an original line sold `sold` units with amount A
 * on a bill with subtotal S and bill discount D:
 *  G(x) = round(A × x / sold)            the line's share for x units
 *  F(x) = G(x) − round(G(x) × D / S)     less its share of the bill discount (F = G when S = 0)
 *  refund for returning q more units after r already returned = F(r + q) − F(r)
 * Cumulative, so many small returns never refund more than one return of the same total units.
 */

export const BILL_MAX_LINES = 50;
export const BILL_MAX_PRICE_MINOR = 1_000_000_000; // Rs 1 crore a unit
export const BILL_MAX_QTY = 1_000_000;
export const PAYMENT_MODES = ["cash", "wallet"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export function isPaymentMode(v: unknown): v is PaymentMode {
  return typeof v === "string" && (PAYMENT_MODES as readonly string[]).includes(v);
}

/** Quantity in thousandths of the base unit, or null when it has more than 3 decimals or is not positive. */
export function qtyMilli(qty: number): number | null {
  if (!Number.isFinite(qty) || qty <= 0 || qty > BILL_MAX_QTY) return null;
  const m = Math.round(qty * 1000);
  if (m <= 0 || Math.abs(m - qty * 1000) > 1e-6) return null;
  return m;
}

/** round(a × b / c) half up, for non-negative integers, exact (BigInt). */
export function mulDivRound(a: number, b: number, c: number): number {
  if (c <= 0) throw new Error("DIV_BY_ZERO");
  const n = BigInt(a) * BigInt(b);
  const d = BigInt(c);
  return Number((n * 2n + d) / (2n * d));
}

export interface BillLineInput {
  readonly qty: number; // base unit, ≤ 3 decimals
  readonly unitPriceMinor: number; // paisa per base unit
  readonly discountMinor: number; // paisa off this line
}

export interface BillTotals {
  readonly lineAmounts: readonly number[];
  readonly subtotalMinor: number;
  readonly discountMinor: number;
  readonly totalMinor: number;
}

export type BillError = "NO_LINES" | "TOO_MANY_LINES" | "BAD_QTY" | "BAD_PRICE" | "BAD_DISCOUNT";

/** Totals for a sale bill, or the first rule it breaks. */
export function billTotals(
  lines: readonly BillLineInput[],
  billDiscountMinor = 0,
): BillTotals | BillError {
  if (lines.length === 0) return "NO_LINES";
  if (lines.length > BILL_MAX_LINES) return "TOO_MANY_LINES";
  const amounts: number[] = [];
  for (const l of lines) {
    const q = qtyMilli(l.qty);
    if (q === null) return "BAD_QTY";
    if (
      !Number.isInteger(l.unitPriceMinor) ||
      l.unitPriceMinor < 0 ||
      l.unitPriceMinor > BILL_MAX_PRICE_MINOR
    )
      return "BAD_PRICE";
    const gross = mulDivRound(q, l.unitPriceMinor, 1000);
    if (!Number.isInteger(l.discountMinor) || l.discountMinor < 0 || l.discountMinor > gross)
      return "BAD_DISCOUNT";
    amounts.push(gross - l.discountMinor);
  }
  const subtotal = amounts.reduce((s, a) => s + a, 0);
  if (!Number.isInteger(billDiscountMinor) || billDiscountMinor < 0 || billDiscountMinor > subtotal)
    return "BAD_DISCOUNT";
  return {
    lineAmounts: amounts,
    subtotalMinor: subtotal,
    discountMinor: billDiscountMinor,
    totalMinor: subtotal - billDiscountMinor,
  };
}

export interface ReturnLineBasis {
  readonly soldQty: number; // original line quantity
  readonly lineAmountMinor: number; // original line amount (after line discount)
  readonly billSubtotalMinor: number;
  readonly billDiscountMinor: number;
  readonly alreadyReturnedQty: number;
}

/** F(x): what x returned units are worth, after their share of the bill discount. */
function returnValue(b: ReturnLineBasis, xMilli: number, soldMilli: number): number {
  const g = mulDivRound(b.lineAmountMinor, xMilli, soldMilli);
  if (b.billSubtotalMinor <= 0 || b.billDiscountMinor <= 0) return g;
  return g - mulDivRound(g, b.billDiscountMinor, b.billSubtotalMinor);
}

/** Refund for returning `qty` more units of one original line, or null if that is more than is left. */
export function returnRefund(b: ReturnLineBasis, qty: number): number | null {
  const sold = qtyMilli(b.soldQty);
  const q = qtyMilli(qty);
  const done = b.alreadyReturnedQty === 0 ? 0 : qtyMilli(b.alreadyReturnedQty);
  if (sold === null || q === null || done === null || done + q > sold) return null;
  return returnValue(b, done + q, sold) - returnValue(b, done, sold);
}

/** Bill numbers are made on the phone, offline: a 4-letter device code and a counter. */
export const BILL_NO_RE = /^[A-HJ-NP-Z2-9]{4}-\d{1,6}$/;
const DEVICE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1

/** A device code from 4 random numbers in [0, 1). */
export function deviceCode(random: readonly number[]): string {
  return random
    .slice(0, 4)
    .map((r) => DEVICE_ALPHABET[Math.floor(r * DEVICE_ALPHABET.length) % DEVICE_ALPHABET.length])
    .join("");
}

export function formatBillNo(device: string, n: number): string {
  return `${device}-${String(n).padStart(4, "0")}`;
}
