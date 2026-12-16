import { describe, expect, it } from "vitest";
import { parseAmount, parseBankLines, parseDate, parseMatch } from "./bank-lines";

describe("bank lines", () => {
  it("reads dates", () => {
    expect(parseDate("2026-12-16")).toBe("2026-12-16");
    expect(parseDate("16/12/2026")).toBe("2026-12-16");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("Date")).toBeNull();
  });
  it("reads rupee amounts to paisa", () => {
    expect(parseAmount("50,000.00")).toBe(5_000_000);
    expect(parseAmount("Rs 500")).toBe(50_000);
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("0")).toBeNull();
  });
  it("reads pasted rows, skips a heading and reports bad rows", () => {
    const r = parseBankLines(
      "Date\tAmount\tReference\n16/12/2026\t50,000.00\tCash dep HBL-1001\n2026-12-16,700,RAAST TRF 99\nnope,1,x\n",
    );
    expect(r.lines).toEqual([
      {
        channel: "BANK",
        value_date: "2026-12-16",
        amount_minor: 5_000_000,
        reference: "Cash dep HBL-1001",
      },
      {
        channel: "RAAST",
        value_date: "2026-12-16",
        amount_minor: 70_000,
        reference: "RAAST TRF 99",
      },
    ]);
    expect(r.bad).toEqual([4]);
    expect(parseBankLines("2026-12-16,700,ref,CHEQUE").bad).toEqual([1]);
  });
  it("reads match results", () => {
    expect(parseMatch("ok")).toBe("ok");
    expect(parseMatch("zzz")).toBe("failed");
  });
});
