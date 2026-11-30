/**
 * Seller payouts (T-032). Mirrors the database functions in migration seller_payouts
 * (founder approval 30 Nov 2026). The database stays the authority; this lets screens show
 * a seller what is coming and why.
 *
 * 1. Each delivered parcel is worth COD minus every booked charge; a returned parcel costs
 *    its delivery fee (return fee).
 * 2. A COD parcel counts only after the rider's cash for it is deposited; deposits clear a
 *    rider's parcels in delivery order.
 * 3. Negative items stay in the next payout, so what a seller owes is netted automatically.
 * 4. No payout while on hold, when the total is not positive, or below the minimum.
 */
export interface PayoutParcel {
  readonly id: string;
  readonly state: "DELIVERED" | "RTO_DELIVERED";
  readonly codMinor: number;
  readonly deliveryFeeMinor: number;
  /** COD fee + insurance + tax from the booked price (0 for old bookings without one). */
  readonly otherChargesMinor: number;
  readonly riderId: string | null;
  readonly deliveredAt: Date | null;
  readonly inPayout: boolean;
  readonly openDispute: boolean;
}

export function sellerNetMinor(p: PayoutParcel): number {
  return p.state === "DELIVERED"
    ? p.codMinor - p.deliveryFeeMinor - p.otherChargesMinor
    : -p.deliveryFeeMinor;
}

/** Parcels of one rider whose COD is covered by the cash that rider has deposited. */
export function cashClearedIds(
  parcels: readonly PayoutParcel[],
  riderId: string,
  depositedMinor: number,
): Set<string> {
  const time = (p: PayoutParcel): number => p.deliveredAt?.getTime() ?? 0;
  const mine = parcels
    .filter((p) => p.riderId === riderId && p.state === "DELIVERED" && p.codMinor > 0)
    .sort((a, b) => time(a) - time(b) || Number(a.id > b.id) - Number(a.id < b.id));
  const cleared = new Set<string>();
  let running = 0;
  for (const p of mine) {
    running += p.codMinor;
    if (running > depositedMinor) break;
    cleared.add(p.id);
  }
  return cleared;
}

export interface PayoutPlanInput {
  readonly parcels: readonly PayoutParcel[];
  /** Total cash each rider has deposited, by rider id. */
  readonly depositedByRider: ReadonlyMap<string, number>;
  readonly holdUntil: Date | null;
  readonly now: Date;
  readonly minMinor: number;
  readonly targetHours: number;
}

export type PayoutPlan =
  | {
      readonly pay: true;
      readonly amountMinor: number;
      readonly itemIds: readonly string[];
      readonly dueBy: Date;
    }
  | {
      readonly pay: false;
      readonly reason: "ON_HOLD" | "NOTHING_DUE" | "BELOW_MINIMUM";
      readonly balanceMinor: number;
    };

export function planPayout(input: PayoutPlanInput): PayoutPlan {
  const cleared = new Set<string>();
  for (const [rider, deposited] of input.depositedByRider) {
    for (const id of cashClearedIds(input.parcels, rider, deposited)) cleared.add(id);
  }
  const items = input.parcels.filter(
    (p) =>
      !p.inPayout &&
      !p.openDispute &&
      (p.state === "RTO_DELIVERED" || p.codMinor === 0 || cleared.has(p.id)),
  );
  const total = items.reduce((sum, p) => sum + sellerNetMinor(p), 0);
  if (input.holdUntil && input.holdUntil > input.now)
    return { pay: false, reason: "ON_HOLD", balanceMinor: total };
  if (total <= 0) return { pay: false, reason: "NOTHING_DUE", balanceMinor: total };
  if (total < input.minMinor) return { pay: false, reason: "BELOW_MINIMUM", balanceMinor: total };
  return {
    pay: true,
    amountMinor: total,
    itemIds: items.map((p) => p.id),
    dueBy: new Date(input.now.getTime() + input.targetHours * 3_600_000),
  };
}
