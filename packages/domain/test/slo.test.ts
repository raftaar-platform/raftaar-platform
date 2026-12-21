import { describe, expect, it } from "vitest";
import { alertChanges, SLO_LIMITS, sloOk, STATUS_AREAS } from "../src/slo.js";

describe("service-level checks (T-150)", () => {
  it("passes at the limit and fails above it", () => {
    expect(sloOk("email_queue", 15)).toBe(true);
    expect(sloOk("email_queue", 15.1)).toBe(false);
    expect(sloOk("jobs_dead", 0)).toBe(true);
    expect(sloOk("jobs_dead", 1)).toBe(false);
    expect(sloOk("sync_lag", Number.NaN)).toBe(false);
  });
  it("opens new failures once and clears recovered ones, including the test alert", () => {
    expect(alertChanges({ email_queue: 40, sync_lag: 2 }, ["sync_lag", "test_alert"])).toEqual({
      open: ["email_queue"],
      clear: ["sync_lag", "test_alert"],
    });
    expect(alertChanges({ email_queue: 40 }, ["email_queue"])).toEqual({ open: [], clear: [] });
  });
  it("covers every check on the status page", () => {
    const covered = Object.values(STATUS_AREAS).flat().sort();
    expect(covered).toEqual(Object.keys(SLO_LIMITS).sort());
  });
});
