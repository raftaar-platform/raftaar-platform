import { describe, expect, it } from "vitest";
import { businessDate, closeNeedsNote, stockVariance } from "../src/stock-count.js";

describe("stockVariance", () => {
  it("matches a clean count", () => {
    const v = stockVariance(["A", "B"], ["b", "a", "A"]);
    expect(v).toEqual({ expected: 2, counted: 2, matched: 2, missing: [], extra: [] });
    expect(closeNeedsNote(v)).toBe(false);
  });
  it("finds missing and extra parcels", () => {
    const v = stockVariance(["A", "B", "C"], ["A", "D"]);
    expect(v.missing).toEqual(["B", "C"]);
    expect(v.extra).toEqual(["D"]);
    expect(v.matched).toBe(1);
    expect(closeNeedsNote(v)).toBe(true);
  });
});

describe("businessDate", () => {
  it("uses Pakistan time", () => {
    expect(businessDate(new Date("2026-12-15T20:30:00Z"))).toBe("2026-12-16");
    expect(businessDate(new Date("2026-12-15T18:00:00Z"))).toBe("2026-12-15");
  });
});
