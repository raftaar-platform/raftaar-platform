/**
 * Returns to seller (RTO) (T-136, FL-17). Pure.
 * A return must be handed back to the seller within 48 hours of being started. The hub screen
 * sorts by time left and flags those due within 12 hours and those already late.
 */
export const RTO_SLA_HOURS = 48;
export const RTO_DUE_SOON_HOURS = 12;

export const RTO_REASONS = [
  "ATTEMPTS_EXHAUSTED",
  "REFUSED",
  "SELLER_REQUEST",
  "BAD_ADDRESS",
  "DAMAGED_PACKING",
  "OTHER",
] as const;
export type RtoReason = (typeof RTO_REASONS)[number];

export type RtoSlaStatus = "ok" | "due_soon" | "overdue";

export interface RtoSla {
  readonly deadline: Date;
  /** Whole hours left, negative when late. */
  readonly hoursLeft: number;
  readonly status: RtoSlaStatus;
}

export function rtoSla(startedAt: Date, now: Date): RtoSla {
  const deadline = new Date(startedAt.getTime() + RTO_SLA_HOURS * 3_600_000);
  const msLeft = deadline.getTime() - now.getTime();
  const hoursLeft = msLeft >= 0 ? Math.floor(msLeft / 3_600_000) : -Math.ceil(-msLeft / 3_600_000);
  const status: RtoSlaStatus =
    msLeft < 0 ? "overdue" : msLeft <= RTO_DUE_SOON_HOURS * 3_600_000 ? "due_soon" : "ok";
  return { deadline, hoursLeft, status };
}

/** Most urgent first: overdue, then due soon, then by deadline. */
export function byUrgency<T extends { readonly startedAt: Date }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
}
