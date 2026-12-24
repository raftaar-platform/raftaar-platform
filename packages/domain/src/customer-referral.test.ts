import { describe, expect, it } from "vitest";
import {
  CUSTOMER_REFERRAL,
  creditToUse,
  isCustomerReferralCode,
  isReferralCode,
  isRiderReferralCode,
  normaliseCustomerReferralCode,
} from "./referral";

describe("customer referrals", () => {
  it("customer codes are RC- and distinct from seller and rider codes", () => {
    expect(isCustomerReferralCode("RC-7K2M9P")).toBe(true);
    expect(isCustomerReferralCode("RX-7K2M9P")).toBe(false);
    expect(isReferralCode("RC-7K2M9P") || isRiderReferralCode("RC-7K2M9P")).toBe(false);
    expect(normaliseCustomerReferralCode("rc7k2m9p")).toBe("RC-7K2M9P");
  });
  it("Rs 50 comes off the price, never below zero", () => {
    expect(creditToUse(CUSTOMER_REFERRAL.newcomerCreditMinor, 15700)).toEqual({
      creditMinor: 5000,
      payMinor: 10700,
    });
    expect(creditToUse(0, 15700)).toEqual({ creditMinor: 0, payMinor: 15700 });
    expect(creditToUse(20000, 15700)).toEqual({ creditMinor: 5000, payMinor: 10700 });
    expect(creditToUse(5000, 3000)).toEqual({ creditMinor: 2900, payMinor: 100 });
    expect(creditToUse(-100, 15700).creditMinor).toBe(0);
  });
});
