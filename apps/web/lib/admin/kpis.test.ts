import { describe, expect, it } from "vitest";
import { kpiRange, kpiTiles } from "./kpis";

describe("KPI tiles", () => {
  it("builds six tiles from the database numbers", () => {
    const t = kpiTiles({
      t1_payout: { on_time: 19, paid: 20, overdue_now: 0 },
      first_attempt: { first_attempt: 80, delivered: 100 },
      rto: { returned: 5, outcomes: 100 },
      cash_variance: {
        abs_difference_minor: 1000,
        expected_minor: 1000000,
        closes: 10,
        short_closes: 1,
      },
      hub_dwell: { median_hours: 30, exits: 50 },
      sync_lag: { p50_minutes: 1, p95_minutes: 4, events: 200 },
    });
    expect(t.map((x) => x.value)).toEqual([95, 80, 5, 0.1, 30, 4]);
    expect(t.map((x) => x.state)).toEqual(["good", "bad", "good", "good", "bad", "good"]);
    expect(kpiTiles(null).every((x) => x.state === "none")).toBe(true);
  });
  it("keeps ranges sensible", () => {
    expect(kpiRange("2026-12-01", "2026-12-10", "2026-12-19")).toEqual({
      from: "2026-12-01",
      to: "2026-12-10",
    });
    expect(kpiRange(null, null, "2026-12-19")).toEqual({ from: "2026-11-20", to: "2026-12-19" });
    expect(kpiRange("2026-12-15", "2026-12-10", "2026-12-19")).toEqual({
      from: "2026-11-11",
      to: "2026-12-10",
    });
  });
});
