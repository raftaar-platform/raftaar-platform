import { describe, expect, it } from "vitest";
import {
  RIDER_REFERRAL,
  isReferralCode,
  isRiderReferralCode,
  normaliseRiderReferralCode,
  riderReferralStep,
  riderRewardReleasable,
} from "./referral";

describe("rider referrals", () => {
  it("rider codes are RD- and never seller codes", () => {
    expect(isRiderReferralCode("RD-7K2M9P")).toBe(true);
    expect(isRiderReferralCode("RX-7K2M9P")).toBe(false);
    expect(isReferralCode("RD-7K2M9P")).toBe(false);
    expect(normaliseRiderReferralCode(" rd7k2m9p ")).toBe("RD-7K2M9P");
  });
  it("newcomer earns at 50 deliveries within 60 days", () => {
    expect(riderReferralStep(49, 10).newcomer).toBe(false);
    expect(riderReferralStep(50, 10).newcomer).toBe(true);
    expect(riderReferralStep(50, 61).newcomer).toBe(false);
  });
  it("referrer reward is held at 100 within 30 days, else expires", () => {
    expect(riderReferralStep(99, 29).referrer).toBe("pending");
    expect(riderReferralStep(100, 30).referrer).toBe("hold");
    expect(riderReferralStep(100, 31).referrer).toBe("expired");
  });
  it("release needs the hold over and no cash left with the new rider", () => {
    expect(riderRewardReleasable(0, true)).toBe(true);
    expect(riderRewardReleasable(1500, true)).toBe(false);
    expect(riderRewardReleasable(0, false)).toBe(false);
    expect(RIDER_REFERRAL.referrerRewardMinor).toBe(150000);
  });
});
