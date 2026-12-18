import { describe, expect, it } from "vitest";
import {
  canApproveOverride,
  canTempUnlock,
  effectiveCashStatus,
  pakistanMidnightAfter,
  TEMP_UNLOCK_LIMIT_PKR_MINOR,
} from "../src/wallet-override.js";

const pkr = (rs: number) => ({ amountMinor: rs * 100, currency: "PKR" as const });
const limit = { amountMinor: TEMP_UNLOCK_LIMIT_PKR_MINOR, currency: "PKR" as const };

describe("wallet overrides (T-142)", () => {
  it("manual lock always wins", () => {
    expect(effectiveCashStatus(pkr(0), { manualLock: true, tempUnlock: null })).toBe("LOCKED");
    expect(effectiveCashStatus(pkr(35_000), { manualLock: true, tempUnlock: { limit } })).toBe(
      "LOCKED",
    );
  });
  it("temporary unlock lifts the cash lock below Rs 40,000 only", () => {
    expect(effectiveCashStatus(pkr(32_000), { manualLock: false, tempUnlock: null })).toBe(
      "LOCKED",
    );
    expect(effectiveCashStatus(pkr(32_000), { manualLock: false, tempUnlock: { limit } })).toBe(
      "WARN",
    );
    expect(effectiveCashStatus(pkr(40_000), { manualLock: false, tempUnlock: { limit } })).toBe(
      "LOCKED",
    );
    expect(effectiveCashStatus(pkr(10_000), { manualLock: false, tempUnlock: { limit } })).toBe(
      "OK",
    );
  });
  it("checks who may get a temporary unlock", () => {
    const o = { manualLock: false, unlocksLast7Days: 0, limit };
    expect(canTempUnlock(pkr(31_000), o)).toBeNull();
    expect(canTempUnlock(pkr(20_000), o)).toBe("not_locked");
    expect(canTempUnlock(pkr(41_000), o)).toBe("over_limit");
    expect(canTempUnlock(pkr(31_000), { ...o, unlocksLast7Days: 2 })).toBe("too_many");
    expect(canTempUnlock(pkr(31_000), { ...o, manualLock: true })).toBe("manual_lock");
  });
  it("needs two different people", () => {
    expect(canApproveOverride("a", "a")).toBe("same_person");
    expect(canApproveOverride("a", "b")).toBeNull();
  });
  it("ends at midnight Pakistan time", () => {
    expect(pakistanMidnightAfter(new Date("2026-12-18T10:00:00Z")).toISOString()).toBe(
      "2026-12-18T19:00:00.000Z",
    );
    expect(pakistanMidnightAfter(new Date("2026-12-18T20:00:00Z")).toISOString()).toBe(
      "2026-12-19T19:00:00.000Z",
    );
  });
});
