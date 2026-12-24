import { describe, expect, it } from "vitest";
import {
  cleanLandmark,
  isBuyerToken,
  isCancelReason,
  linkErrorFrom,
  parseView,
  pinOk,
  rupees,
} from "../lib/public/buyer-link";
import { PRIVATE_PATHS } from "../lib/public/site-map";

describe("buyer link", () => {
  it("accepts only 32-character url-safe tokens", () => {
    expect(isBuyerToken("abcdefghijklmnopqrstuvwxyz012-_A")).toBe(true);
    expect(isBuyerToken("short")).toBe(false);
    expect(isBuyerToken("abcdefghijklmnopqrstuvwxyz012-_/")).toBe(false);
    expect(isBuyerToken(null)).toBe(false);
  });

  it("reads the view defensively", () => {
    const v = parseView({
      awb: "REPK0000000018",
      shop: "Link Shop",
      name: "Ahmed",
      address: "House 1",
      city: "Islamabad",
      cod_minor: 350000,
      currency: "PKR",
      stage: "booked",
      confirmed: true,
      can_cancel: true,
    });
    expect(v?.confirmed).toBe(true);
    expect(v?.canChange).toBe(false);
    expect(rupees(v?.codMinor ?? 0)).toBe("Rs 3,500");
    expect(parseView({ awb: "X", stage: "lost", cod_minor: 0 })).toBeNull();
    expect(parseView(null)).toBeNull();
  });

  it("uses the database pin limit (200 m) and maps errors", () => {
    expect(pinOk({ lat: 33.7, lng: 73.06, accuracy: 200 })).toBe(true);
    expect(pinOk({ lat: 33.7, lng: 73.06, accuracy: 201 })).toBe(false);
    expect(pinOk({ lat: 95, lng: 73.06, accuracy: 10 })).toBe(false);
    expect(linkErrorFrom("LINK_EXPIRED")).toBe("expired");
    expect(linkErrorFrom("TOO_LATE")).toBe("too_late");
    expect(linkErrorFrom("boom")).toBe("other");
  });

  it("cleans landmarks, checks reasons and keeps the page out of search", () => {
    expect(cleanLandmark("  near   the   mosque ")).toBe("near the mosque");
    expect(cleanLandmark("a")).toBeNull();
    expect(isCancelReason("not_ordered")).toBe(true);
    expect(isCancelReason("angry")).toBe(false);
    expect(PRIVATE_PATHS).toContain("/c/");
  });
});
