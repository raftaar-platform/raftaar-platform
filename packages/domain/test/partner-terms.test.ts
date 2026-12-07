import { describe, expect, it } from "vitest";
import {
  freelanceStopPay,
  outletCommission,
  PARTNER_TERMS,
  permanentRiderGross,
} from "../src/index.js";

describe("partner terms (ADR 0015)", () => {
  it("pays a freelance stop by distance", () => {
    expect(freelanceStopPay(0).amountMinor).toBe(8_000);
    expect(freelanceStopPay(3).amountMinor).toBe(8_000);
    expect(freelanceStopPay(3.2).amountMinor).toBe(9_200);
    expect(freelanceStopPay(10).amountMinor).toBe(16_400);
    expect(freelanceStopPay(10, false).amountMinor).toBe(3_000);
    expect(() => freelanceStopPay(-1)).toThrow();
  });
  it("gives the outlet 12% of the fee before tax", () => {
    expect(outletCommission({ amountMinor: 35_000, currency: "PKR" }).amountMinor).toBe(4_200);
    expect(outletCommission({ amountMinor: 333, currency: "PKR" }).amountMinor).toBe(39);
    expect(() => outletCommission({ amountMinor: -1, currency: "PKR" })).toThrow();
  });
  it("pays a permanent rider basic + per parcel", () => {
    expect(permanentRiderGross("Punjab", 0).amountMinor).toBe(4_000_000);
    expect(permanentRiderGross("punjab", 500).amountMinor).toBe(4_000_000 + 500 * 2_000);
    expect(permanentRiderGross("Sindh", 0).amountMinor).toBe(4_300_000);
    expect(() => permanentRiderGross("Mars", 1)).toThrow();
    expect(() => permanentRiderGross("Punjab", 1.5)).toThrow();
  });
  it("keeps the approved headline numbers", () => {
    expect(PARTNER_TERMS.outlet.commissionBps).toBe(1_200);
    expect(PARTNER_TERMS.permanentRider.probationMonths).toBe(3);
    expect(PARTNER_TERMS.hub.perParcelHandled.amountMinor).toBe(1_500);
  });
});
