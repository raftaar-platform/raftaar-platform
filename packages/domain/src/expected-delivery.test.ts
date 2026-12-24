import { describe, expect, it } from "vitest";
import { expectedDelivery, pkClock } from "./expected-delivery.js";

// 2026-12-24 is a Thursday; 2026-12-26 Saturday; 2026-12-27 Sunday.
const base = { service: "inter_city" as const, promisedOn: null, today: "2026-12-24", hour: 10 };

describe("expectedDelivery", () => {
  it("shows the promise once picked up, until it passes", () => {
    expect(expectedDelivery({ ...base, state: "IN_TRANSIT", promisedOn: "2026-12-28" })).toEqual({
      kind: "promise",
      day: "2026-12-28",
    });
    expect(expectedDelivery({ ...base, state: "DEST_HUB", promisedOn: "2026-12-24" })?.kind).toBe(
      "promise",
    );
  });

  it("estimates the next working day once the promise has passed", () => {
    expect(
      expectedDelivery({
        ...base,
        state: "DEST_HUB",
        promisedOn: "2026-12-22",
        today: "2026-12-26",
      }),
    ).toEqual({ kind: "estimate", day: "2026-12-28" }); // Saturday + 1 working day skips Sunday
  });

  it("before pickup: booked before 12:00 is picked today", () => {
    // pickup Thu 24, inter-city 3 working days -> Mon 28 (Sunday skipped)
    expect(expectedDelivery({ ...base, state: "BOOKED" })).toEqual({
      kind: "estimate",
      day: "2026-12-28",
    });
    expect(expectedDelivery({ ...base, state: "CONFIRMED", service: "intra_city" })?.day).toBe(
      "2026-12-25",
    );
  });

  it("before pickup: after the cut-off or on Sunday, pickup is the next working day", () => {
    expect(expectedDelivery({ ...base, state: "BOOKED", hour: 12 })?.day).toBe("2026-12-29");
    expect(
      expectedDelivery({
        ...base,
        state: "PICKUP_FAILED",
        service: "intra_city",
        today: "2026-12-27",
        hour: 9,
      })?.day,
    ).toBe("2026-12-29"); // Sunday -> pickup Mon 28 -> +1 = Tue 29
  });

  it("out for delivery is today; a failed attempt is the next working day", () => {
    expect(expectedDelivery({ ...base, state: "OUT_FOR_DELIVERY" })?.day).toBe("2026-12-24");
    expect(expectedDelivery({ ...base, state: "ATTEMPT_FAILED", today: "2026-12-26" })?.day).toBe(
      "2026-12-28",
    );
  });

  it("gives no day for finished, returned, lost, cancelled or on-hold parcels", () => {
    for (const state of [
      "DELIVERED",
      "RTO_INITIATED",
      "RTO_DELIVERED",
      "LOST_DAMAGED",
      "CANCELLED",
      "ON_HOLD",
    ] as const) {
      expect(expectedDelivery({ ...base, state, promisedOn: "2026-12-28" })).toBeNull();
    }
  });

  it("gives no estimate before pickup without a service", () => {
    expect(expectedDelivery({ ...base, state: "BOOKED", service: null })).toBeNull();
  });
});

describe("pkClock", () => {
  it("uses Pakistan time (UTC+5)", () => {
    expect(pkClock(new Date("2026-12-24T19:30:00Z"))).toEqual({ today: "2026-12-25", hour: 0 });
    expect(pkClock(new Date("2026-12-24T06:59:00Z"))).toEqual({ today: "2026-12-24", hour: 11 });
  });
});
