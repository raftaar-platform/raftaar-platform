/** Seller fulfilment (T-308, ADR 0036): read the month's counts and price them with the approved card. */
import { fulfilmentStatement, type Packaging, type Statement } from "@raftaar/domain";

export const PACKAGING_LABEL: Record<Packaging, string> = {
  SELLER: "Seller's own packaging",
  FLYER_S: "Plain flyer, small (Rs 15)",
  FLYER_L: "Plain flyer, large (Rs 25)",
  BOX_S: "Plain box, small (Rs 60)",
  BOX_M: "Plain box, medium (Rs 100)",
};
export const PACKAGINGS = Object.keys(PACKAGING_LABEL) as Packaging[];
export const isPackaging = (v: unknown): v is Packaging =>
  typeof v === "string" && (PACKAGINGS as string[]).includes(v);

/** Free storage for pilot sellers: 30 days from their first bin. */
export function freeDaysLeft(firstHoldOn: string | null, monthStart: string): number {
  if (!firstHoldOn) return 0;
  const first = Date.parse(`${firstHoldOn}T00:00:00Z`);
  const start = Date.parse(`${monthStart}T00:00:00Z`);
  if (Number.isNaN(first) || Number.isNaN(start)) return 0;
  return Math.max(0, 30 - Math.round((start - first) / 864e5));
}

const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/** Turn fulfilment_month() output into a priced statement. */
export function priceMonth(raw: unknown, monthStart: string): Statement {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const arr = (x: unknown) => (Array.isArray(x) ? x : []);
  const rec = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
  return fulfilmentStatement({
    daysInMonth: n(o.days_in_month) || 30,
    receipts: arr(o.receipts).map(n),
    holds: arr(o.holds).map((h) => ({
      kind: rec(h).kind === "PALLET" ? ("PALLET" as const) : ("BIN" as const),
      days: n(rec(h).days),
    })),
    orders: arr(o.orders).map((x) => ({
      items: n(rec(x).items),
      packaging: isPackaging(rec(x).packaging) ? (rec(x).packaging as Packaging) : "SELLER",
    })),
    returns: n(o.returns),
    freeDaysLeft: freeDaysLeft(
      typeof o.first_hold_on === "string" ? o.first_hold_on : null,
      monthStart,
    ),
  });
}
