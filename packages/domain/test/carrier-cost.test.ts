import { describe, expect, it } from "vitest";
import { contractProblem, proratedRentMinor, tripCostMinor } from "../src/carrier-cost.js";

describe("carrier contracts (T-149)", () => {
  it("checks terms by type", () => {
    expect(
      contractProblem({ type: "MONTHLY_HOLD", monthlyRentMinor: 3_000_000, boxRateMinor: null }),
    ).toBeNull();
    expect(
      contractProblem({ type: "MONTHLY_HOLD", monthlyRentMinor: null, boxRateMinor: null }),
    ).toBe("rent");
    expect(
      contractProblem({ type: "PER_BOX", monthlyRentMinor: null, boxRateMinor: 30000 }),
    ).toBeNull();
    expect(contractProblem({ type: "PER_BOX", monthlyRentMinor: 1, boxRateMinor: 30000 })).toBe(
      "extra_terms",
    );
    expect(contractProblem({ type: "PER_BOX", monthlyRentMinor: null, boxRateMinor: 0 })).toBe(
      "box_rate",
    );
    expect(
      contractProblem({ type: "PER_TRIP", monthlyRentMinor: null, boxRateMinor: null }),
    ).toBeNull();
    expect(contractProblem({ type: "MONTHLY_HOLD", monthlyRentMinor: 5, boxRateMinor: 1 })).toBe(
      "extra_terms",
    );
    expect(contractProblem({ type: "PER_TRIP", monthlyRentMinor: 5, boxRateMinor: null })).toBe(
      "extra_terms",
    );
    expect(contractProblem({ type: "PER_TRIP", monthlyRentMinor: null, boxRateMinor: 5 })).toBe(
      "extra_terms",
    );
  });
  it("guards empty months and missing rates", () => {
    expect(proratedRentMinor(3000, 0, 31)).toBe(0);
    expect(proratedRentMinor(3000, 5, 0)).toBe(0);
    expect(proratedRentMinor(3100, 40, 31)).toBe(3100);
    expect(tripCostMinor("PER_BOX", 2, null, null)).toBe(0);
    expect(tripCostMinor("PER_TRIP", 2, null, null)).toBe(0);
    expect(tripCostMinor("MONTHLY_HOLD", 2, 5, 5)).toBe(0);
  });
  it("pro-rates monthly rent", () => {
    expect(proratedRentMinor(3_000_000, 31, 31)).toBe(3_000_000);
    expect(proratedRentMinor(3_100_000, 10, 31)).toBe(1_000_000);
    expect(proratedRentMinor(3_000_000, 0, 30)).toBe(0);
  });
  it("costs a trip", () => {
    expect(tripCostMinor("PER_BOX", 4, 30000, null)).toBe(120000);
    expect(tripCostMinor("PER_TRIP", 4, null, 2_500_000)).toBe(2_500_000);
    expect(tripCostMinor("MONTHLY_HOLD", 4, null, null)).toBe(0);
  });
});
