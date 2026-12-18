import { describe, expect, it } from "vitest";
import { changePercent, isBigChange, rateProblem } from "../src/pricing-change.js";

describe("pricing admin rules (T-145)", () => {
  const ok = { baseMinor: 13500, perExtraKgMinor: 14800, codFeeBps: 100, codFeeMinMinor: 5000 };
  it("checks rate bounds", () => {
    expect(rateProblem(ok)).toBeNull();
    expect(rateProblem({ ...ok, baseMinor: -1 })).toBe("base");
    expect(rateProblem({ ...ok, baseMinor: 1.5 })).toBe("base");
    expect(rateProblem({ ...ok, perExtraKgMinor: 20_000_000 })).toBe("extra");
    expect(rateProblem({ ...ok, codFeeBps: 2500 })).toBe("cod_bps");
    expect(rateProblem({ ...ok, codFeeMinMinor: -5 })).toBe("cod_min");
  });
  it("measures change from live", () => {
    expect(changePercent(10000, 12000)).toBe(20);
    expect(changePercent(15700, 13500)).toBe(-14);
    expect(changePercent(null, 100)).toBeNull();
    expect(changePercent(0, 100)).toBeNull();
    expect(isBigChange(20)).toBe(true);
    expect(isBigChange(-25)).toBe(true);
    expect(isBigChange(19.9)).toBe(false);
    expect(isBigChange(null)).toBe(false);
  });
});
