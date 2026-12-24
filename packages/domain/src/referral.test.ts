import { describe, expect, it } from "vitest";
import {
  isReferralCode,
  newcomerCredit,
  normaliseReferralCode,
  qualifies,
  referralBlock,
  type SellerIdentity,
} from "./referral.js";

const a: SellerIdentity = {
  sellerId: "a",
  ownerIds: ["u1"],
  phone: "+923001234567",
  pickupAddress: "House 1, Street 2, G-9",
  cnicHashes: ["h1"],
};
const b: SellerIdentity = {
  sellerId: "b",
  ownerIds: ["u2"],
  phone: "+923111234567",
  pickupAddress: "Flat 3, Blue Area",
  cnicHashes: ["h2"],
};

describe("seller referrals", () => {
  it("reads codes", () => {
    expect(isReferralCode("RX-7K2M9P")).toBe(true);
    expect(isReferralCode("rx-7k2m9p")).toBe(true);
    expect(isReferralCode("RX-7K2M0P")).toBe(false);
    expect(normaliseReferralCode(" rx7k2m9p ")).toBe("RX-7K2M9P");
  });
  it("allows a genuine referral", () => {
    expect(referralBlock(a, b, false)).toBeNull();
  });
  it("blocks self-referral by seller, owner, phone, address or CNIC", () => {
    expect(referralBlock(a, a, false)).toBe("self");
    expect(referralBlock(a, { ...b, ownerIds: ["u1"] }, false)).toBe("self");
    expect(referralBlock(a, { ...b, phone: a.phone }, false)).toBe("self");
    expect(referralBlock(a, { ...b, pickupAddress: "house 1 street 2 g9" }, false)).toBe("self");
    expect(referralBlock(a, { ...b, cnicHashes: ["h1"] }, false)).toBe("self");
  });
  it("blocks rings", () => {
    expect(referralBlock(a, b, true)).toBe("ring");
  });
  it("credits the newcomer on the first 10 parcels only", () => {
    expect(newcomerCredit(1)).toBe(2000);
    expect(newcomerCredit(10)).toBe(2000);
    expect(newcomerCredit(11)).toBe(0);
  });
  it("qualifies on the 50th delivery within 60 days", () => {
    expect(qualifies(50, 30)).toBe(true);
    expect(qualifies(49, 30)).toBe(false);
    expect(qualifies(50, 61)).toBe(false);
  });
});
