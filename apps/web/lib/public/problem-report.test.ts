import { describe, expect, it } from "vitest";
import { isProblemError, isProblemReason, looksLikePkMobile, PROBLEM_TEXT } from "./problem-report";

describe("problem report (T-548)", () => {
  it("accepts common Pakistani mobile forms", () => {
    expect(looksLikePkMobile("0300 1234567")).toBe(true);
    expect(looksLikePkMobile("+92 300 1234567")).toBe(true);
    expect(looksLikePkMobile("923001234567")).toBe(true);
    expect(looksLikePkMobile("3001234567")).toBe(true);
    expect(looksLikePkMobile("042 1234567")).toBe(false);
    expect(looksLikePkMobile("")).toBe(false);
  });
  it("knows reasons and errors", () => {
    expect(isProblemReason("DAMAGED")).toBe(true);
    expect(isProblemReason("FRAUD")).toBe(false);
    expect(isProblemError("NOT_MATCHED")).toBe(true);
    expect(isProblemError("x")).toBe(false);
  });
  it("has every reason and error in both languages", () => {
    for (const l of ["en", "ur"] as const) {
      expect(Object.keys(PROBLEM_TEXT[l].reasons)).toHaveLength(6);
      expect(Object.keys(PROBLEM_TEXT[l].errors)).toHaveLength(7);
    }
  });
});
