/**
 * Wallet overrides with a two-person rule (T-142, FL-18, ADR 0028; founder decision 16 Dec 2026).
 * - Temporary unlock: a rider locked by cash (BR-02) may take COD again until midnight Pakistan
 *   time, up to a higher cash limit (PKR 40,000), at most twice in 7 days. A hub manager asks and
 *   a different finance or admin person approves.
 * - Manual lock: finance or admin can lock any rider at once (with a reason); releasing it needs
 *   a second person.
 */
import { compare, type Money } from "./money.js";
import { type CashLimits, type CashStatus, riderCashStatus } from "./rider-wallet.js";

export const TEMP_UNLOCK_LIMIT_PKR_MINOR = 40_000_00;
export const TEMP_UNLOCKS_PER_7_DAYS = 2;

export interface WalletOverrides {
  readonly manualLock: boolean;
  /** Active approved temporary unlock (not expired). */
  readonly tempUnlock: { readonly limit: Money } | null;
}

/** BR-02 status after overrides: a manual lock always wins; a temporary unlock lifts LOCKED below its limit. */
export function effectiveCashStatus(
  cash: Money,
  overrides: WalletOverrides,
  limits?: CashLimits,
): CashStatus {
  if (overrides.manualLock) return "LOCKED";
  const base = riderCashStatus(cash, limits);
  if (base === "LOCKED" && overrides.tempUnlock && compare(cash, overrides.tempUnlock.limit) < 0)
    return "WARN";
  return base;
}

export type UnlockRefusal =
  "not_locked" | "over_limit" | "too_many" | "manual_lock" | "same_person";

/** Can a temporary unlock be requested (and later approved) for this rider now? */
export function canTempUnlock(
  cash: Money,
  opts: {
    readonly manualLock: boolean;
    readonly unlocksLast7Days: number;
    readonly limit: Money;
    readonly limits?: CashLimits;
  },
): UnlockRefusal | null {
  if (opts.manualLock) return "manual_lock";
  if (riderCashStatus(cash, opts.limits) !== "LOCKED") return "not_locked";
  if (compare(cash, opts.limit) >= 0) return "over_limit";
  if (opts.unlocksLast7Days >= TEMP_UNLOCKS_PER_7_DAYS) return "too_many";
  return null;
}

/** Two-person rule: whoever asked (or locked) cannot also approve. */
export function canApproveOverride(requestedBy: string, approver: string): UnlockRefusal | null {
  return requestedBy === approver ? "same_person" : null;
}

/** End of the current day in Pakistan (UTC+5, no daylight saving), as a UTC Date. */
export function pakistanMidnightAfter(now: Date): Date {
  const pk = new Date(now.getTime() + 5 * 3600_000);
  const next = Date.UTC(pk.getUTCFullYear(), pk.getUTCMonth(), pk.getUTCDate() + 1);
  return new Date(next - 5 * 3600_000);
}
