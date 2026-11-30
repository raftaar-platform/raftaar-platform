/** T-032: same scenario as supabase/tests/seller_payouts.test.sql, amounts worked out by hand. */
import { describe, expect, it } from "vitest";
import { cashClearedIds, planPayout, sellerNetMinor, type PayoutParcel } from "../src/index.js";

const now = new Date("2026-11-30T12:00:00Z");
const at = (h: number) => new Date(now.getTime() - h * 3_600_000);
const base = { riderId: "rider-1", inPayout: false, openDispute: false } as const;

const p1: PayoutParcel = {
  ...base,
  id: "p1",
  state: "DELIVERED",
  codMinor: 250_000,
  deliveryFeeMinor: 45_000,
  otherChargesMinor: 13_000,
  deliveredAt: at(2),
};
const p2: PayoutParcel = {
  ...base,
  id: "p2",
  state: "DELIVERED",
  codMinor: 100_000,
  deliveryFeeMinor: 30_000,
  otherChargesMinor: 0,
  deliveredAt: at(1),
};
const p3: PayoutParcel = {
  ...base,
  id: "p3",
  state: "DELIVERED",
  codMinor: 0,
  deliveryFeeMinor: 30_000,
  otherChargesMinor: 10_600,
  deliveredAt: at(1),
};
const p4: PayoutParcel = {
  ...base,
  id: "p4",
  state: "RTO_DELIVERED",
  codMinor: 150_000,
  deliveryFeeMinor: 30_000,
  otherChargesMinor: 0,
  riderId: null,
  deliveredAt: null,
};
const all = [p1, p2, p3, p4];
const plan = (deposited: number, extra: Partial<Parameters<typeof planPayout>[0]> = {}) =>
  planPayout({
    parcels: all,
    depositedByRider: new Map([["rider-1", deposited]]),
    holdUntil: null,
    now,
    minMinor: 50_000,
    targetHours: 24,
    ...extra,
  });

describe("seller payouts (T-032)", () => {
  it("values each parcel: COD minus every charge; a return costs its delivery fee", () => {
    expect(all.map(sellerNetMinor)).toEqual([192_000, 70_000, -40_600, -30_000]);
  });

  it("deposits clear a rider's COD parcels in delivery order", () => {
    expect([...cashClearedIds(all, "rider-1", 0)]).toEqual([]);
    expect([...cashClearedIds(all, "rider-1", 249_999)]).toEqual([]);
    expect([...cashClearedIds(all, "rider-1", 250_000)]).toEqual(["p1"]);
    expect([...cashClearedIds(all, "rider-1", 350_000)]).toEqual(["p1", "p2"]);
  });

  it("same delivery time is cleared by id; a missing time counts as earliest", () => {
    const a: PayoutParcel = { ...p1, id: "b", codMinor: 100, deliveredAt: at(1) };
    const b: PayoutParcel = { ...p1, id: "a", codMinor: 100, deliveredAt: at(1) };
    const c: PayoutParcel = { ...p1, id: "z", codMinor: 100, deliveredAt: null };
    expect([...cashClearedIds([a, b, c], "rider-1", 200)]).toEqual(["z", "a"]);
  });

  it("before any deposit the seller only owes: carried forward", () => {
    expect(plan(0)).toEqual({ pay: false, reason: "NOTHING_DUE", balanceMinor: -70_600 });
  });

  it("a hold stops the payout", () => {
    expect(plan(250_000, { holdUntil: new Date(now.getTime() + 7 * 86_400_000) })).toMatchObject({
      pay: false,
      reason: "ON_HOLD",
    });
  });

  it("after Rs 2,500 is deposited: Rs 1,214 for p1, p3 and p4, due in 24 hours", () => {
    expect(plan(250_000)).toEqual({
      pay: true,
      amountMinor: 121_400,
      itemIds: ["p1", "p3", "p4"],
      dueBy: new Date("2026-12-01T12:00:00Z"),
    });
  });

  it("below the minimum it waits; disputed and already-paid parcels are left out", () => {
    const later = all.map((p) => (p.id === "p2" ? p : { ...p, inPayout: true }));
    expect(plan(350_000, { parcels: later, minMinor: 80_000 })).toMatchObject({
      pay: false,
      reason: "BELOW_MINIMUM",
      balanceMinor: 70_000,
    });
    expect(plan(350_000, { parcels: later })).toMatchObject({
      pay: true,
      amountMinor: 70_000,
      itemIds: ["p2"],
    });
    const disputed = later.map((p) => (p.id === "p2" ? { ...p, openDispute: true } : p));
    expect(plan(350_000, { parcels: disputed })).toMatchObject({
      pay: false,
      reason: "NOTHING_DUE",
    });
  });
});
