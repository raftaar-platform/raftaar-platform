import { describe, expect, it } from "vitest";
import { byUrgency, RTO_REASONS, rtoSla } from "../src/rto.js";

const t0 = new Date("2026-12-15T00:00:00Z");
const at = (h: number) => new Date(t0.getTime() + h * 3_600_000);

describe("rtoSla", () => {
  it("gives 48 hours", () => {
    expect(rtoSla(t0, t0)).toMatchObject({ hoursLeft: 48, status: "ok" });
    expect(rtoSla(t0, t0).deadline.toISOString()).toBe("2026-12-17T00:00:00.000Z");
  });
  it("is due soon in the last 12 hours", () => {
    expect(rtoSla(t0, at(36)).status).toBe("due_soon");
    expect(rtoSla(t0, at(35.9)).status).toBe("ok");
  });
  it("is overdue after 48 hours", () => {
    expect(rtoSla(t0, at(48.5))).toMatchObject({ hoursLeft: -1, status: "overdue" });
    expect(rtoSla(t0, at(48)).status).toBe("due_soon");
  });
});

describe("byUrgency", () => {
  it("puts the oldest return first", () => {
    const list = byUrgency([
      { startedAt: at(5), id: "b" },
      { startedAt: at(1), id: "a" },
    ]);
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("has the agreed reasons", () => {
    expect(RTO_REASONS).toContain("ATTEMPTS_EXHAUSTED");
  });
});
