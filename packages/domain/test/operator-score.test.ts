import { describe, expect, it } from "vitest";
import { isLateTrip, operatorScore } from "../src/operator-score.js";

const base = {
  trips: 10,
  lateTrips: 0,
  cratesReceived: 50,
  sealProblems: 0,
  parcelsExpected: 500,
  parcelsMissing: 0,
};

describe("operatorScore", () => {
  it("is new until enough trips", () => {
    expect(operatorScore({ ...base, trips: 2 })).toEqual({ score: null, band: "new" });
  });
  it("is 100 for a clean record", () => {
    expect(operatorScore(base)).toEqual({ score: 100, band: "good" });
  });
  it("weighs seals 40, missing 40, late 20", () => {
    expect(operatorScore({ ...base, sealProblems: 5 }).score).toBe(96);
    expect(operatorScore({ ...base, parcelsMissing: 50 }).score).toBe(96);
    expect(operatorScore({ ...base, lateTrips: 5 }).score).toBe(90);
  });
  it("bands and clamps", () => {
    expect(operatorScore({ ...base, lateTrips: 10, sealProblems: 10 }).band).toBe("poor");
    expect(
      operatorScore({ ...base, lateTrips: 99, sealProblems: 999, parcelsMissing: 9999 }).score,
    ).toBe(0);
    expect(operatorScore({ ...base, lateTrips: 6, sealProblems: 2 }).band).toBe("watch");
  });
});

describe("isLateTrip", () => {
  const t0 = new Date("2026-12-15T00:00:00Z");
  it("allows the grace period", () => {
    expect(isLateTrip(t0, new Date("2026-12-15T10:59:00Z"), 9)).toBe(false);
    expect(isLateTrip(t0, new Date("2026-12-15T11:01:00Z"), 9)).toBe(true);
  });
});
