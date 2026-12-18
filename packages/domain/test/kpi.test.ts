import { describe, expect, it } from "vitest";
import { KPI_TARGETS, kpiState, ratioPercent } from "../src/kpi.js";

describe("KPIs (T-147)", () => {
  it("computes ratios", () => {
    expect(ratioPercent(17, 20)).toBe(85);
    expect(ratioPercent(1, 3)).toBe(33.3);
    expect(ratioPercent(0, 0)).toBeNull();
  });
  it("colours against targets", () => {
    expect(kpiState("first_attempt", 85)).toBe("good");
    expect(kpiState("first_attempt", 84.9)).toBe("bad");
    expect(kpiState("rto", 12)).toBe("bad");
    expect(kpiState("sync_lag", 3)).toBe("good");
    expect(kpiState("t1_payout", null)).toBe("none");
    expect(KPI_TARGETS).toHaveLength(6);
  });
});
