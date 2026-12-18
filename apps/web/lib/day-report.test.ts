import { describe, expect, it } from "vitest";
import { parseDayReport, reportDay } from "./day-report";

describe("day report", () => {
  it("reads the report", () => {
    const r = parseDayReport({
      day: "2026-12-19",
      node: { code: "ISB-OUT-78", name: "Ahmed Mobiles", partner: true },
      cash_by_kind: [{ kind: "delivery", in_minor: 150000, out_minor: 0 }],
      receipts: {
        count: 2,
        cash_minor: 50000,
        other_minor: 0,
        ledger_cash_minor: 50000,
        match: true,
      },
      counter_cod: { parcels: 1, cod_minor: 150000 },
      rider_deposits: { count: 0, amount_minor: 0 },
      bank_deposits: { count: 0, amount_minor: 0 },
      close: null,
      commission: { parcels: 1, amount_minor: 2000 },
      cash_now_minor: 200000,
    });
    expect(r?.receipts.match).toBe(true);
    expect(r?.counterCod.codMinor).toBe(150000);
    expect(r?.close).toBeNull();
    expect(parseDayReport(null)).toBeNull();
  });
  it("accepts only sensible days", () => {
    expect(reportDay("2026-12-18", "2026-12-19")).toBe("2026-12-18");
    expect(reportDay("2026-12-20", "2026-12-19")).toBe("2026-12-19");
    expect(reportDay("2024-01-01", "2026-12-19")).toBe("2026-12-19");
    expect(reportDay("bad", "2026-12-19")).toBe("2026-12-19");
  });
});
