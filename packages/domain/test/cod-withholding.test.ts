import { describe, expect, it } from "vitest";
import {
  codWithholdingMinor,
  isValidNtn,
  whtDepositProblem,
  withholdingRateBps,
} from "../src/cod-withholding.js";

const INCOME_TAX = { atlRateBps: 200, nonAtlRateBps: 400 };

describe("COD withholding (T-175)", () => {
  it("2% for active taxpayers, 4% otherwise", () => {
    expect(withholdingRateBps(INCOME_TAX, "ACTIVE")).toBe(200);
    expect(withholdingRateBps(INCOME_TAX, "NOT_ACTIVE")).toBe(400);
    expect(withholdingRateBps(INCOME_TAX, "UNKNOWN")).toBe(400);
    expect(codWithholdingMinor(150000, "seller_portal", "ACTIVE", [INCOME_TAX])).toBe(3000);
    expect(codWithholdingMinor(150000, "api", "UNKNOWN", [INCOME_TAX])).toBe(6000);
  });
  it("rounds to the paisa and sums several rules", () => {
    expect(codWithholdingMinor(12345, "marketplace", "ACTIVE", [INCOME_TAX])).toBe(247);
    expect(
      codWithholdingMinor(10000, "seller_portal", "ACTIVE", [
        INCOME_TAX,
        { atlRateBps: 200, nonAtlRateBps: 200 },
      ]),
    ).toBe(400);
  });
  it("nothing on prepaid parcels, counter walk-ins or without rules", () => {
    expect(codWithholdingMinor(0, "seller_portal", "ACTIVE", [INCOME_TAX])).toBe(0);
    expect(codWithholdingMinor(-5, "seller_portal", "ACTIVE", [INCOME_TAX])).toBe(0);
    expect(codWithholdingMinor(Number.NaN, "seller_portal", "ACTIVE", [INCOME_TAX])).toBe(0);
    expect(codWithholdingMinor(150000, "counter", "UNKNOWN", [INCOME_TAX])).toBe(0);
    expect(codWithholdingMinor(150000, "seller_portal", "UNKNOWN", [])).toBe(0);
  });
  it("checks NTN shape", () => {
    expect(isValidNtn("1234567")).toBe(true);
    expect(isValidNtn("1234567-8")).toBe(true);
    expect(isValidNtn("3520212345671")).toBe(true);
    expect(isValidNtn("12345")).toBe(false);
  });
});

describe("deposits of withheld tax (T-176)", () => {
  const base = {
    amountMinor: 11000,
    outstandingMinor: 19000,
    cpr: "IT-2026-000123",
    recordedBy: "a",
  };
  it("accepts a valid deposit approved by someone else", () => {
    expect(whtDepositProblem(base)).toBeNull();
    expect(whtDepositProblem({ ...base, approver: "b" })).toBeNull();
  });
  it("refuses bad amounts, CPRs, over-deposits and self-approval", () => {
    expect(whtDepositProblem({ ...base, amountMinor: 0 })).toBe("amount");
    expect(whtDepositProblem({ ...base, amountMinor: 1.5 })).toBe("amount");
    expect(whtDepositProblem({ ...base, cpr: "x" })).toBe("cpr");
    expect(whtDepositProblem({ ...base, amountMinor: 20000 })).toBe("more_than_withheld");
    expect(whtDepositProblem({ ...base, approver: "a" })).toBe("same_person");
  });
});
