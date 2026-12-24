/**
 * Rewards slice 2 (T-075): badges, weekly streaks and seller/rider challenges.
 *
 * - Activity only: no chance, no paid entry. Points are not money.
 * - Badges and streaks are shown, not paid: they never add points by themselves.
 * - A challenge is set by an admin for a date range (Pakistan days): reach the target number of
 *   delivered parcels inside the range and the bonus points are added once (the database does
 *   the adding; this file mirrors the rule for display).
 */
export type BadgeCode =
  "FIRST_10" | "CENTURY" | "THOUSAND" | "CLEAN_WEEK" | "TOP_RATED" | "STREAK_4" | "STREAK_12";

export interface ActivityStats {
  /** Parcels delivered, all time. */
  readonly deliveredTotal: number;
  /** Parcels delivered in the last 7 days. */
  readonly delivered7d: number;
  /** Parcels sent back to the seller (RTO) in the last 7 days; sellers only. */
  readonly rto7d: number;
  /** Rider rating average (shown from 10 ratings), or null. */
  readonly ratingAverage: number | null;
  /** Current weekly streak (see weeklyStreak). */
  readonly streakWeeks: number;
}

export const BADGE_RULES = {
  first: 10,
  century: 100,
  thousand: 1000,
  cleanWeekMinDelivered: 5,
  topRated: 4.8,
  streakShort: 4,
  streakLong: 12,
} as const;

/** Weekly streak threshold: deliveries needed in a week for it to count. */
export const STREAK_MIN_PER_WEEK = { seller: 1, rider: 5 } as const;

/** Badges earned now. Order: biggest delivery milestone first, then the rest. */
export const earnedBadges = (s: ActivityStats, role: "seller" | "rider"): BadgeCode[] => {
  const out: BadgeCode[] = [];
  if (s.deliveredTotal >= BADGE_RULES.thousand) out.push("THOUSAND");
  else if (s.deliveredTotal >= BADGE_RULES.century) out.push("CENTURY");
  else if (s.deliveredTotal >= BADGE_RULES.first) out.push("FIRST_10");
  if (role === "seller" && s.delivered7d >= BADGE_RULES.cleanWeekMinDelivered && s.rto7d === 0)
    out.push("CLEAN_WEEK");
  if (role === "rider" && s.ratingAverage !== null && s.ratingAverage >= BADGE_RULES.topRated)
    out.push("TOP_RATED");
  if (s.streakWeeks >= BADGE_RULES.streakLong) out.push("STREAK_12");
  else if (s.streakWeeks >= BADGE_RULES.streakShort) out.push("STREAK_4");
  return out;
};

const DAY = 86_400_000;
const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

/** Monday of the week containing `day` (a YYYY-MM-DD Pakistan date). */
export const weekStart = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return isoDay(new Date(d.getTime() - back * DAY));
};

/**
 * Consecutive weeks (Monday start) with at least `minPerWeek` deliveries, counting back from
 * this week. If this week has not reached the minimum yet, the streak is still alive and counts
 * back from last week.
 */
export const weeklyStreak = (
  weekCounts: ReadonlyMap<string, number> | Readonly<Record<string, number>>,
  today: string,
  minPerWeek: number,
): number => {
  const get = (w: string): number =>
    weekCounts instanceof Map
      ? (weekCounts.get(w) ?? 0)
      : ((weekCounts as Readonly<Record<string, number>>)[w] ?? 0);
  let w = new Date(`${weekStart(today)}T00:00:00Z`);
  if (get(isoDay(w)) < minPerWeek) w = new Date(w.getTime() - 7 * DAY);
  let n = 0;
  while (get(isoDay(w)) >= minPerWeek && n < 520) {
    n += 1;
    w = new Date(w.getTime() - 7 * DAY);
  }
  return n;
};

export interface Challenge {
  readonly target: number;
  readonly startsOn: string;
  readonly endsOn: string;
}

export type ChallengeState = "UPCOMING" | "OPEN" | "DONE" | "MISSED";

/** Where a challenge stands for one seller or rider on `today` (YYYY-MM-DD, Pakistan). */
export const challengeState = (c: Challenge, progress: number, today: string): ChallengeState => {
  if (progress >= c.target) return "DONE";
  if (today < c.startsOn) return "UPCOMING";
  if (today > c.endsOn) return "MISSED";
  return "OPEN";
};

/** Limits an admin can set (mirrors the database checks). */
export const CHALLENGE_LIMITS = { maxTarget: 10_000, maxBonus: 5_000, maxDays: 92 } as const;
