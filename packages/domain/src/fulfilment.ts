/**
 * Seller fulfilment at main hubs (T-308, ADR 0036). Pure.
 * Price card approved by the founder on 23 Dec 2026 (docs/research/t307-seller-fulfilment.md).
 * Amounts in paisa. This builds the monthly statement only; taking the fees from COD payouts is a
 * separate money-handling decision.
 */
export const FULFILMENT_PRICES = {
  receivePerUnit: 500,
  receiveMinPerDelivery: 20000,
  binPerMonth: 20000,
  palletPerMonth: 300000,
  pickPackPerOrder: 3000,
  extraItem: 500,
  returnHandling: 3000,
  packaging: { FLYER_S: 1500, FLYER_L: 2500, BOX_S: 6000, BOX_M: 10000, SELLER: 0 },
  freeStorageDays: 30,
} as const;

export type Packaging = keyof typeof FULFILMENT_PRICES.packaging;

export interface StatementInput {
  /** Units in each inbound delivery this month. */
  readonly receipts: readonly number[];
  /** Days each bin or pallet was held this month (pro-rated by days in month). */
  readonly holds: readonly { readonly kind: "BIN" | "PALLET"; readonly days: number }[];
  readonly daysInMonth: number;
  /** Packed orders: total items and packaging used. */
  readonly orders: readonly { readonly items: number; readonly packaging: Packaging }[];
  readonly returns: number;
  /** Days of free storage still left at the start of the month (pilot sellers). */
  readonly freeDaysLeft: number;
}

export interface Statement {
  readonly receivingMinor: number;
  readonly storageMinor: number;
  readonly pickPackMinor: number;
  readonly packagingMinor: number;
  readonly returnsMinor: number;
  readonly totalMinor: number;
}

const whole = (n: number) => Math.max(0, Math.floor(n));

export function receivingFee(units: number): number {
  const u = whole(units);
  if (u === 0) return 0;
  return Math.max(FULFILMENT_PRICES.receiveMinPerDelivery, u * FULFILMENT_PRICES.receivePerUnit);
}

export function pickPackFee(items: number): number {
  const i = whole(items);
  if (i === 0) return 0;
  return FULFILMENT_PRICES.pickPackPerOrder + (i - 1) * FULFILMENT_PRICES.extraItem;
}

export function fulfilmentStatement(s: StatementInput): Statement {
  const dim = Math.max(1, whole(s.daysInMonth));
  const free = Math.min(dim, whole(s.freeDaysLeft));
  const storageMinor = s.holds.reduce((sum, h) => {
    const days = Math.max(0, Math.min(dim, whole(h.days)) - free);
    const rate =
      h.kind === "PALLET" ? FULFILMENT_PRICES.palletPerMonth : FULFILMENT_PRICES.binPerMonth;
    return sum + Math.round((rate * days) / dim);
  }, 0);
  const receivingMinor = s.receipts.reduce((sum, u) => sum + receivingFee(u), 0);
  const pickPackMinor = s.orders.reduce((sum, o) => sum + pickPackFee(o.items), 0);
  const packagingMinor = s.orders.reduce(
    (sum, o) => sum + (o.items > 0 ? FULFILMENT_PRICES.packaging[o.packaging] : 0),
    0,
  );
  const returnsMinor = whole(s.returns) * FULFILMENT_PRICES.returnHandling;
  return {
    receivingMinor,
    storageMinor,
    pickPackMinor,
    packagingMinor,
    returnsMinor,
    totalMinor: receivingMinor + storageMinor + pickPackMinor + packagingMinor + returnsMinor,
  };
}

/** Units a seller can still order from: on hand less what open orders already hold. */
export const availableUnits = (onHand: number, reserved: number): number =>
  Math.max(0, whole(onHand) - whole(reserved));
