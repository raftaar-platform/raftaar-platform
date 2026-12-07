import { describe, expect, it } from "vitest";
import {
  canGiveParcel,
  freelanceLevel,
  freelanceLimits,
  SECURITY_DEPOSITS,
} from "../src/freelance-limits.js";

const rs = (r: number) => ({ amountMinor: r * 100, currency: "PKR" as const });

describe("freelance rider levels (ADR 0019)", () => {
  it("starts at Rs 3,000 and 10 parcels", () => {
    const l = freelanceLimits(0, false, rs(0));
    expect(l).toEqual({ level: 1, cashLimit: rs(3_000), parcelCap: 10 });
  });
  it("rises to 5k, 10k, 15k at 50, 150, 300 COD deliveries", () => {
    expect(freelanceLevel(49, false).level).toBe(1);
    expect(freelanceLevel(50, false).cashLimit).toEqual(rs(5_000));
    expect(freelanceLevel(150, false).cashLimit).toEqual(rs(10_000));
    expect(freelanceLevel(300, false).cashLimit).toEqual(rs(15_000));
    expect(freelanceLevel(5_000, false).level).toBe(4);
  });
  it("a recent shortage holds the rider at level 1", () => {
    expect(freelanceLevel(400, true).level).toBe(1);
  });
  it("a deposit raises the limit to the deposit, capped at Rs 50,000, and lifts the parcel cap", () => {
    expect(freelanceLimits(0, false, rs(30_000))).toEqual({
      level: 1,
      cashLimit: rs(30_000),
      parcelCap: null,
    });
    expect(freelanceLimits(0, false, rs(80_000)).cashLimit).toEqual(SECURITY_DEPOSITS.riderMax);
    expect(freelanceLimits(300, false, rs(2_000)).cashLimit).toEqual(rs(15_000));
  });
  it("rejects bad input", () => {
    expect(() => freelanceLevel(-1, false)).toThrow();
    expect(() => freelanceLevel(1.5, false)).toThrow();
    expect(() => freelanceLimits(0, false, rs(-1))).toThrow();
  });
});

describe("canGiveParcel", () => {
  const l1 = freelanceLimits(0, false, rs(0));
  it("allows a parcel within the limit", () => {
    expect(canGiveParcel(l1, 100_000, 3, 200_000)).toBe("OK");
  });
  it("refuses COD that would pass the limit", () => {
    expect(canGiveParcel(l1, 200_000, 3, 100_001)).toBe("RIDER_COD_OVER_LIMIT");
  });
  it("refuses the 11th parcel at level 1", () => {
    expect(canGiveParcel(l1, 0, 10, 0)).toBe("RIDER_PARCEL_CAP");
  });
});
