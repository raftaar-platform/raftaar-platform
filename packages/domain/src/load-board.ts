/**
 * Truck and van load board (T-306, FL-31, ADR 0035). Mirrors public.award_freight_load.
 * A bid counts only if the carrier still has a usable per-trip contract on the route, is not
 * suspended and the link is open. Lowest fare wins; ties go to the earlier arrival, then the
 * earlier bid. Two no-shows suspend a carrier for 30 days.
 */
export interface FreightBid {
  readonly id: string;
  readonly priceMinor: number;
  readonly arriveEta: number;
  readonly updatedAt: number;
  readonly eligible: boolean;
}

export function pickWinner(bids: readonly FreightBid[]): FreightBid | null {
  let best: FreightBid | null = null;
  for (const b of bids) {
    if (!b.eligible) continue;
    if (
      !best ||
      b.priceMinor < best.priceMinor ||
      (b.priceMinor === best.priceMinor &&
        (b.arriveEta < best.arriveEta ||
          (b.arriveEta === best.arriveEta && b.updatedAt < best.updatedAt)))
    )
      best = b;
  }
  return best;
}

export const NO_SHOW_LIMIT = 2;
export const SUSPENSION_DAYS = 30;

/** After a no-show: new count and whether the carrier is now suspended. */
export function afterNoShow(noShows: number): { noShows: number; suspended: boolean } {
  const n = Math.max(0, Math.floor(noShows)) + 1;
  return { noShows: n, suspended: n >= NO_SHOW_LIMIT };
}
