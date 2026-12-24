import { describe, expect, it } from "vitest";
import {
  REWARDS,
  pointsToNextLevel,
  rewardBalance,
  rewardExpiry,
  rewardLevel,
  rewardLifetime,
} from "./rewards.js";

describe("rewards (T-075)", () => {
  it("levels come from lifetime points", () => {
    expect(rewardLevel(0)).toBe("BRONZE");
    expect(rewardLevel(499)).toBe("BRONZE");
    expect(rewardLevel(500)).toBe("SILVER");
    expect(rewardLevel(2000)).toBe("GOLD");
    expect(rewardLevel(9999)).toBe("PLATINUM");
    expect(rewardLevel(-10)).toBe("BRONZE");
  });

  it("says how far the next level is", () => {
    expect(pointsToNextLevel(0)).toEqual({ next: "SILVER", needed: 500 });
    expect(pointsToNextLevel(1990)).toEqual({ next: "GOLD", needed: 10 });
    expect(pointsToNextLevel(5000)).toBeNull();
  });

  it("points expire 12 months after they were earned", () => {
    expect(rewardExpiry(new Date("2026-12-24T10:00:00Z")).toISOString()).toBe(
      "2027-12-24T10:00:00.000Z",
    );
  });

  it("balance drops expired points and counts take-backs; lifetime keeps all", () => {
    const now = new Date("2027-06-01T00:00:00Z");
    const p = REWARDS.sellerPointsPerDelivery;
    const entries = [
      { points: p, expiresAt: new Date("2027-12-01T00:00:00Z") },
      { points: p, expiresAt: new Date("2027-12-02T00:00:00Z") },
      { points: -p, expiresAt: new Date("2027-12-02T00:00:00Z") },
      { points: p, expiresAt: new Date("2027-05-01T00:00:00Z") },
    ];
    expect(rewardBalance(entries, now)).toBe(10);
    expect(rewardLifetime(entries)).toBe(20);
  });
});
