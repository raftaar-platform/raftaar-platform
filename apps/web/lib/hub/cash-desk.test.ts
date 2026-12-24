import { describe, expect, it } from "vitest";
import { CASH_TEXT, cashErrorFrom, cleanSlip, countedToMinor } from "./cash-desk";
import { rs } from "../shared/format";

describe("cash desk", () => {
  it("reads the amount short from a refused close", () => {
    expect(cashErrorFrom("CASH_SHORT_DAY_STAYS_OPEN", "short_minor=125000")).toEqual({
      error: "short",
      shortMinor: 125000,
    });
    expect(cashErrorFrom("CASH_SHORT_DAY_STAYS_OPEN", null)).toEqual({
      error: "short",
      shortMinor: undefined,
    });
  });
  it("maps the other database errors", () => {
    expect(cashErrorFrom("NOT_STAFF_AT_THIS_NODE").error).toBe("not_staff");
    expect(cashErrorFrom("MORE_THAN_CASH_HELD").error).toBe("more_than_held");
    expect(cashErrorFrom("SLIP_ALREADY_USED").error).toBe("slip_used");
    expect(cashErrorFrom("SLIP_REQUIRED").error).toBe("slip");
    expect(cashErrorFrom("SLIP_PHOTO_MISSING").error).toBe("photo");
    expect(cashErrorFrom("COUNT_REQUIRED").error).toBe("count");
    expect(cashErrorFrom("boom").error).toBe("failed");
  });
  it("takes whole rupees only, never an empty count", () => {
    expect(countedToMinor("12,500")).toBe(1_250_000);
    expect(countedToMinor("0")).toBe(0);
    expect(countedToMinor("")).toBeNull();
    expect(countedToMinor("12.5")).toBeNull();
    expect(countedToMinor("-5")).toBeNull();
  });
  it("cleans slip numbers", () => {
    expect(cleanSlip(" hbl-778899 ")).toBe("HBL-778899");
    expect(cleanSlip("x")).toBeNull();
    expect(cleanSlip("a b c d")).toBeNull();
  });
  it("shows rupees", () => {
    expect(rs(1_250_000)).toBe("Rs 12,500");
  });
  it("has every message in both languages", () => {
    expect(Object.keys(CASH_TEXT.ur.errors).sort()).toEqual(
      Object.keys(CASH_TEXT.en.errors).sort(),
    );
    expect(Object.keys(CASH_TEXT.ur).sort()).toEqual(Object.keys(CASH_TEXT.en).sort());
  });
});
