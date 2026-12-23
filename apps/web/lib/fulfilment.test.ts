import { describe, expect, it } from "vitest";
import { freeDaysLeft, isPackaging, priceMonth } from "./fulfilment";

describe("fulfilment statement", () => {
  it("counts free days from the first bin", () => {
    expect(freeDaysLeft("2026-12-10", "2026-12-01")).toBe(39);
    expect(freeDaysLeft("2026-11-01", "2026-12-01")).toBe(0);
    expect(freeDaysLeft(null, "2026-12-01")).toBe(0);
  });
  it("prices the raw month safely", () => {
    const s = priceMonth(
      {
        days_in_month: 31,
        first_hold_on: "2026-01-01",
        receipts: [9],
        holds: [{ kind: "BIN", days: 31 }],
        orders: [
          { items: 6, packaging: "FLYER_S" },
          { items: 1, packaging: "weird" },
        ],
        returns: 1,
      },
      "2026-12-01",
    );
    expect(s.receivingMinor).toBe(20000);
    expect(s.storageMinor).toBe(20000);
    expect(s.pickPackMinor).toBe(3000 + 2500 + 3000);
    expect(s.packagingMinor).toBe(1500);
    expect(s.returnsMinor).toBe(3000);
    expect(priceMonth(null, "2026-12-01").totalMinor).toBe(0);
  });
  it("checks packaging", () => {
    expect(isPackaging("BOX_M")).toBe(true);
    expect(isPackaging("GIFT")).toBe(false);
  });
});
