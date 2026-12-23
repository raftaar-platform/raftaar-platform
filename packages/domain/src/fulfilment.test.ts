import { describe, expect, it } from "vitest";
import { availableUnits, fulfilmentStatement, pickPackFee, receivingFee } from "./fulfilment.js";

describe("fulfilment price card", () => {
  it("receiving has a Rs 200 minimum per delivery", () => {
    expect(receivingFee(10)).toBe(20000);
    expect(receivingFee(100)).toBe(50000);
    expect(receivingFee(0)).toBe(0);
  });
  it("pick and pack is Rs 30 plus Rs 5 per extra item", () => {
    expect(pickPackFee(1)).toBe(3000);
    expect(pickPackFee(3)).toBe(4000);
    expect(pickPackFee(0)).toBe(0);
  });
  it("matches the approved example: 300 orders, 10 bins", () => {
    const base = {
      receipts: [300],
      holds: Array.from({ length: 10 }, () => ({ kind: "BIN" as const, days: 30 })),
      daysInMonth: 30,
      returns: 0,
      freeDaysLeft: 0,
    };
    const a = fulfilmentStatement({
      ...base,
      orders: Array.from({ length: 300 }, () => ({ items: 1, packaging: "SELLER" as const })),
    });
    expect(a.totalMinor).toBe(1250000);
    const b = fulfilmentStatement({
      ...base,
      orders: Array.from({ length: 300 }, () => ({ items: 1, packaging: "FLYER_S" as const })),
    });
    expect(b.totalMinor).toBe(1700000);
  });
  it("pro-rates storage, honours free days, pallets and returns", () => {
    const s = fulfilmentStatement({
      receipts: [],
      holds: [
        { kind: "BIN", days: 15 },
        { kind: "PALLET", days: 30 },
      ],
      daysInMonth: 30,
      orders: [],
      returns: 2,
      freeDaysLeft: 10,
    });
    expect(s.storageMinor).toBe(Math.round((20000 * 5) / 30) + Math.round((300000 * 20) / 30));
    expect(s.returnsMinor).toBe(6000);
  });
  it("available units never go negative", () => {
    expect(availableUnits(5, 2)).toBe(3);
    expect(availableUnits(1, 4)).toBe(0);
  });
});
