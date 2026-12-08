import { describe, expect, it } from "vitest";
import {
  freelanceStopPay,
  isValidOnboardingFee,
  onboardingFeeSchedule,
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

describe("onboarding fee schedule (ADR 0016, IFRS 15)", () => {
  it("splits Rs 50,000 into 12 parts that add up exactly", () => {
    const s = onboardingFeeSchedule({ amountMinor: 5_000_000, currency: "PKR" });
    expect(s).toHaveLength(12);
    expect(s[0]?.amountMinor).toBe(416_666);
    expect(s[11]?.amountMinor).toBe(416_674);
    expect(s.reduce((t, m) => t + m.amountMinor, 0)).toBe(5_000_000);
  });
  it("splits Rs 25,000 evenly enough", () => {
    const s = onboardingFeeSchedule({ amountMinor: 2_500_000, currency: "PKR" });
    expect(s.reduce((t, m) => t + m.amountMinor, 0)).toBe(2_500_000);
  });
  it("accepts only the two outlet fees", () => {
    expect(isValidOnboardingFee({ amountMinor: 5_000_000, currency: "PKR" })).toBe(true);
    expect(isValidOnboardingFee({ amountMinor: 2_500_000, currency: "PKR" })).toBe(true);
    expect(isValidOnboardingFee({ amountMinor: 3_000_000, currency: "PKR" })).toBe(false);
  });
  it("rejects bad input", () => {
    expect(() => onboardingFeeSchedule({ amountMinor: 0, currency: "PKR" })).toThrow();
    expect(() => onboardingFeeSchedule({ amountMinor: 100, currency: "PKR" }, 0)).toThrow();
  });
});
