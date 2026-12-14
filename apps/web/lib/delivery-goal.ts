/** Website delivery counter (T-167). Pure. Founder: "our real deliveries will be 1,000+". */
export const FIRST_GOAL = 1000;

export interface GoalProgress {
  readonly delivered: number;
  /** 0–100, whole percent towards the current goal. */
  readonly percent: number;
  /** The goal being shown: 1,000 first, then the next round thousand above the count. */
  readonly goal: number;
}

export function goalProgress(delivered: number | null | undefined): GoalProgress {
  const n =
    Number.isFinite(delivered) && (delivered as number) > 0 ? Math.floor(delivered as number) : 0;
  const goal = n < FIRST_GOAL ? FIRST_GOAL : (Math.floor(n / 1000) + 1) * 1000;
  return { delivered: n, goal, percent: Math.min(100, Math.floor((n / goal) * 100)) };
}

/** Eased count-up value for frame t in [0, 1]. */
export function countUp(target: number, t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return Math.round(target * (1 - Math.pow(1 - c, 3)));
}
