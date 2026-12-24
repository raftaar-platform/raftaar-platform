/**
 * Pilot gate (T-203). The pilot passes when, over the last 14 complete Pakistan days, every
 * active day met all three targets and at least 10 of the 14 days were active:
 *   T+1 payouts on time >= 98%, RTO < 10%, cash variance < 0.1%.
 * A day is "active" when it had at least one delivery outcome (delivered or sent to return).
 * A metric with nothing to measure that day (no payouts paid, no cash closes) does not fail it.
 */
export const PILOT_GATE = {
  windowDays: 14,
  minActiveDays: 10,
  t1MinPercent: 98,
  rtoMaxPercent: 10,
  varianceMaxPercent: 0.1,
} as const;

export interface PilotDayInput {
  readonly day: string;
  readonly t1OnTime: number;
  readonly t1Paid: number;
  readonly rtoReturned: number;
  readonly rtoOutcomes: number;
  readonly cashAbsDiffMinor: number;
  readonly cashExpectedMinor: number;
}

export type PilotDayResult =
  | { readonly day: string; readonly status: "idle" }
  | {
      readonly day: string;
      readonly status: "pass" | "fail";
      readonly failed: readonly ("t1" | "rto" | "variance")[];
    };

export function pilotDay(x: PilotDayInput): PilotDayResult {
  if (!(x.rtoOutcomes > 0)) return { day: x.day, status: "idle" };
  const failed: ("t1" | "rto" | "variance")[] = [];
  if (x.t1Paid > 0 && (x.t1OnTime / x.t1Paid) * 100 < PILOT_GATE.t1MinPercent) failed.push("t1");
  if ((x.rtoReturned / x.rtoOutcomes) * 100 >= PILOT_GATE.rtoMaxPercent) failed.push("rto");
  if (
    x.cashExpectedMinor > 0 &&
    (x.cashAbsDiffMinor / x.cashExpectedMinor) * 100 >= PILOT_GATE.varianceMaxPercent
  )
    failed.push("variance");
  return { day: x.day, status: failed.length ? "fail" : "pass", failed };
}

export interface PilotGateResult {
  readonly days: readonly PilotDayResult[];
  readonly active: number;
  readonly failedDays: number;
  readonly passed: boolean;
}

/** `days` = the last 14 complete days, oldest first. */
export function pilotGate(days: readonly PilotDayInput[]): PilotGateResult {
  const res = days.slice(-PILOT_GATE.windowDays).map(pilotDay);
  const active = res.filter((d) => d.status !== "idle").length;
  const failedDays = res.filter((d) => d.status === "fail").length;
  return {
    days: res,
    active,
    failedDays,
    passed:
      res.length === PILOT_GATE.windowDays &&
      active >= PILOT_GATE.minActiveDays &&
      failedDays === 0,
  };
}

export interface KpiWeekTrend {
  /** Delivered in the last 7 days and the 7 before. */
  readonly deliveredNow: number;
  readonly deliveredBefore: number;
  /** Change in delivered, percent of the week before; null when that week had none. */
  readonly deliveredChangePercent: number | null;
  /** RTO percent over each week; null with no delivery outcomes. */
  readonly rtoNow: number | null;
  readonly rtoBefore: number | null;
}

/** Last 7 days against the 7 before (T-203). `days` = daily rows, oldest first. */
export function kpiWeekTrend(
  days: readonly (PilotDayInput & { readonly delivered: number })[],
): KpiWeekTrend {
  const now = days.slice(-7);
  const before = days.slice(-14, -7);
  const sum = (xs: readonly { delivered: number }[]) => xs.reduce((a, x) => a + x.delivered, 0);
  const rto = (xs: readonly PilotDayInput[]) => {
    const out = xs.reduce((a, x) => a + x.rtoOutcomes, 0);
    return out > 0
      ? Math.round((xs.reduce((a, x) => a + x.rtoReturned, 0) / out) * 1000) / 10
      : null;
  };
  const dn = sum(now);
  const db = sum(before);
  return {
    deliveredNow: dn,
    deliveredBefore: db,
    deliveredChangePercent: db > 0 ? Math.round(((dn - db) / db) * 1000) / 10 : null,
    rtoNow: rto(now),
    rtoBefore: rto(before),
  };
}
