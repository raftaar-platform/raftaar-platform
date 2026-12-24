/**
 * Rewards and activity (T-075, slice 1). Mirrors the reward_points migration.
 *
 * - Points are for activity only: no chance, no paid entry, and they are not money (nothing is
 *   posted to the money ledger; a later slice decides what points can be swapped for).
 * - A seller earns points for each of their parcels that is delivered; the rider who delivered
 *   it earns points too (shop deliveries by riders count the same).
 * - If a delivered parcel is later corrected away from DELIVERED (for example a return), the
 *   same points are taken back.
 * - Points expire 12 months after they were earned.
 * - Levels come from lifetime points (earned minus taken back, expired points included).
 */
export const REWARDS = {
  sellerPointsPerDelivery: 10,
  riderPointsPerDelivery: 10,
  expiryMonths: 12,
} as const;

export type RewardLevel = "BRONZE" | "SILVER" | "GOLD" | "PLATINUM";

/** Lowest lifetime points for each level, highest first. */
export const REWARD_LEVELS: readonly { readonly level: RewardLevel; readonly from: number }[] = [
  { level: "PLATINUM", from: 5000 },
  { level: "GOLD", from: 2000 },
  { level: "SILVER", from: 500 },
  { level: "BRONZE", from: 0 },
];

export const rewardLevel = (lifetime: number): RewardLevel =>
  (REWARD_LEVELS.find((l) => lifetime >= l.from) ?? { level: "BRONZE" as const }).level;

/** Points still needed for the next level, or null at the top level. */
export const pointsToNextLevel = (
  lifetime: number,
): { readonly next: RewardLevel; readonly needed: number } | null => {
  const above = [...REWARD_LEVELS].reverse().find((l) => l.from > Math.max(0, lifetime));
  return above ? { next: above.level, needed: above.from - Math.max(0, lifetime) } : null;
};

/** When points earned at `earnedAt` stop counting. */
export const rewardExpiry = (earnedAt: Date): Date => {
  const d = new Date(earnedAt.getTime());
  d.setUTCMonth(d.getUTCMonth() + REWARDS.expiryMonths);
  return d;
};

export interface RewardEntry {
  readonly points: number;
  readonly expiresAt: Date;
}

/** Spendable balance: entries (earned and taken back) that have not expired yet. */
export const rewardBalance = (entries: readonly RewardEntry[], now: Date): number =>
  entries.reduce((s, e) => (e.expiresAt > now ? s + e.points : s), 0);

/** Lifetime points: every entry, expired or not. */
export const rewardLifetime = (entries: readonly RewardEntry[]): number =>
  entries.reduce((s, e) => s + e.points, 0);
