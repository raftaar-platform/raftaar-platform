import { describe, expect, it } from "vitest";
import { addWorkingDays, creditAfter, lateCredit, promiseDate } from "./delivery-promise.js";

const base = { feeMinor: 15700, failReasons: [] as string[], wasOnHold: false };

describe("delivery promise", () => {
  it("counts working days and skips Sunday", () => {
    // 2026-12-26 is a Saturday, 27 a Sunday
    expect(addWorkingDays("2026-12-26", 1)).toBe("2026-12-28");
    expect(addWorkingDays("2026-12-24", 3)).toBe("2026-12-28");
    expect(addWorkingDays("2026-12-27", 0)).toBe("2026-12-28");
  });
  it("promises per service", () => {
    expect(promiseDate("2026-12-24", "intra_city")).toBe("2026-12-25");
    expect(promiseDate("2026-12-24", "inter_city")).toBe("2026-12-28");
    expect(creditAfter("2026-12-25")).toBe("2026-12-26");
  });
  it("credits the full fee only after the grace day", () => {
    const ok = lateCredit({
      ...base,
      service: "intra_city",
      pickedOn: "2026-12-24",
      deliveredOn: "2026-12-26",
    });
    expect(ok.late).toBe(false);
    expect(ok.creditMinor).toBe(0);
    const late = lateCredit({
      ...base,
      service: "intra_city",
      pickedOn: "2026-12-24",
      deliveredOn: "2026-12-28",
    });
    expect(late).toEqual({ promise: "2026-12-25", late: true, creditMinor: 15700 });
  });
  it("no credit when the buyer or address caused the delay, or the parcel was on hold", () => {
    const args = {
      ...base,
      service: "intra_city" as const,
      pickedOn: "2026-12-24",
      deliveredOn: "2026-12-30",
    };
    expect(lateCredit({ ...args, failReasons: ["buyer_rescheduled"] }).creditMinor).toBe(0);
    expect(lateCredit({ ...args, failReasons: ["address_not_found"] }).creditMinor).toBe(0);
    expect(lateCredit({ ...args, wasOnHold: true }).creditMinor).toBe(0);
    expect(lateCredit({ ...args, failReasons: ["other"] }).creditMinor).toBe(15700);
  });
});
