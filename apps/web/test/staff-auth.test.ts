import { describe, expect, it } from "vitest";
import { isLoginError } from "../lib/staff/login-text";
import { isStaff2faError, STAFF_2FA_TEXT } from "../lib/staff/staff-2fa-text";
import { parseMfaStatus, safeStaffNext, STAFF_HOME } from "../lib/staff/staff-auth";

describe("staff two-step sign-in", () => {
  it("reads the database status and treats anything else as none", () => {
    expect(parseMfaStatus("required")).toBe("required");
    expect(parseMfaStatus("verified")).toBe("verified");
    expect(parseMfaStatus("none")).toBe("none");
    expect(parseMfaStatus("admin")).toBe("none");
    expect(parseMfaStatus(null)).toBe("none");
  });

  it("returns only to internal staff pages", () => {
    expect(safeStaffNext("/admin/kyc")).toBe("/admin/kyc");
    expect(safeStaffNext("/admin")).toBe("/admin");
    expect(safeStaffNext("/finance")).toBe("/finance");
    for (const bad of [
      "https://evil.test",
      "//evil.test",
      "/seller",
      "/admin/../seller",
      "/admin?x=1",
      42,
    ]) {
      expect(safeStaffNext(bad)).toBe(STAFF_HOME);
    }
  });

  it("has every message in English and Urdu", () => {
    expect(Object.keys(STAFF_2FA_TEXT.ur.errors)).toEqual(Object.keys(STAFF_2FA_TEXT.en.errors));
    expect(isStaff2faError("wrong")).toBe(true);
    expect(isStaff2faError("toString")).toBe(false);
    expect(isLoginError("toString")).toBe(false);
  });
});
