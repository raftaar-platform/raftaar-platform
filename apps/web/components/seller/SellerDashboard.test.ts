import { describe, expect, it } from "vitest";
import { successRate } from "./SellerDashboard";

describe("seller dashboard", () => {
  it("success rate is delivered over finished parcels", () => {
    expect(successRate(9, 1)).toBe(90);
    expect(successRate(0, 0)).toBeNull();
    expect(successRate(2, 1)).toBe(67);
  });
});
