import { describe, expect, it } from "vitest";
import { type PilotDayInput, pilotDay, pilotGate } from "./pilot-gate.js";

const good = (day: string): PilotDayInput => ({
  day,
  t1OnTime: 50,
  t1Paid: 50,
  rtoReturned: 5,
  rtoOutcomes: 100,
  cashAbsDiffMinor: 0,
  cashExpectedMinor: 1_000_000,
});
const days = (n: number) =>
  Array.from({ length: n }, (_, i) => good(`2027-01-${String(i + 1).padStart(2, "0")}`));

describe("pilotDay", () => {
  it("passes a good day", () => expect(pilotDay(good("d")).status).toBe("pass"));
  it("is idle with no delivery outcomes", () =>
    expect(pilotDay({ ...good("d"), rtoOutcomes: 0 }).status).toBe("idle"));
  it("fails each target at its edge", () => {
    expect(pilotDay({ ...good("d"), t1OnTime: 48 })).toMatchObject({
      status: "fail",
      failed: ["t1"],
    });
    expect(pilotDay({ ...good("d"), t1OnTime: 49 }).status).toBe("pass"); // 98% exactly
    expect(pilotDay({ ...good("d"), rtoReturned: 10 })).toMatchObject({ failed: ["rto"] }); // 10% is not under 10%
    expect(pilotDay({ ...good("d"), cashAbsDiffMinor: 1000 })).toMatchObject({
      failed: ["variance"],
    }); // 0.1%
    expect(pilotDay({ ...good("d"), cashAbsDiffMinor: 999 }).status).toBe("pass");
  });
  it("does not fail metrics with nothing to measure", () => {
    expect(pilotDay({ ...good("d"), t1Paid: 0, t1OnTime: 0, cashExpectedMinor: 0 }).status).toBe(
      "pass",
    );
  });
});

describe("pilotGate", () => {
  it("passes 14 good days", () => expect(pilotGate(days(14)).passed).toBe(true));
  it("needs a full window", () => expect(pilotGate(days(13)).passed).toBe(false));
  it("needs 10 active days", () => {
    const d = days(14).map((x, i) => (i < 5 ? { ...x, rtoOutcomes: 0 } : x));
    expect(pilotGate(d)).toMatchObject({ active: 9, passed: false });
  });
  it("one failed day fails the gate", () => {
    const d = days(14).map((x, i) => (i === 3 ? { ...x, rtoReturned: 20 } : x));
    expect(pilotGate(d)).toMatchObject({ failedDays: 1, passed: false });
  });
  it("uses only the last 14 days", () => {
    const d = [{ ...good("old"), rtoReturned: 50 }, ...days(14)];
    expect(pilotGate(d).passed).toBe(true);
  });
});
