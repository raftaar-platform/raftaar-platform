import { describe, expect, it } from "vitest";
import { cnicLast4, PARTNER_TEXT, parsePartnerApps, partnerErrorFrom } from "./partner-apply";

describe("partner applications", () => {
  it("keeps only the last 4 CNIC digits", () => {
    expect(cnicLast4("35202-1234567-1")).toBe("5671");
    expect(cnicLast4("12")).toBeNull();
    expect(cnicLast4(null)).toBeNull();
  });
  it("maps database errors", () => {
    expect(partnerErrorFrom("SPACE_REQUIRED")).toBe("space");
    expect(partnerErrorFrom("CNIC_REQUIRED")).toBe("cnic");
    expect(partnerErrorFrom("?")).toBe("failed");
  });
  it("reads applications safely", () => {
    const a = parsePartnerApps([
      {
        ref: "RXA-000001",
        kind: "outlet",
        status: "PENDING",
        business: "Ahmed Mobiles",
        city: "Islamabad",
      },
      { ref: 1 },
      { ref: "X", kind: "shop", status: "PENDING" },
    ]);
    expect(a).toHaveLength(1);
    expect(parsePartnerApps(null)).toEqual([]);
  });
  it("has every message in both languages", () => {
    expect(Object.keys(PARTNER_TEXT.ur.errors).sort()).toEqual(
      Object.keys(PARTNER_TEXT.en.errors).sort(),
    );
  });
});
