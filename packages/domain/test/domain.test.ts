import { describe, expect, it } from "vitest";
import {
  add,
  AwbError,
  formatAwb,
  isValidAwb,
  luhnCheckDigit,
  money,
  MoneyError,
  moneyFromMajor,
  parseAwb,
  percentOf,
  riderCashStatus,
  transition,
  type DeliveryProof,
} from "../src/index.js";

describe("money", () => {
  it("rejects fractional minor units", () => {
    expect(() => money(10.5, "PKR")).toThrow(MoneyError);
  });

  it("parses major-unit strings exactly", () => {
    expect(moneyFromMajor("1250.5", "PKR").amountMinor).toBe(125_050);
    expect(moneyFromMajor("-3.07", "AED").amountMinor).toBe(-307);
    expect(() => moneyFromMajor("1.234", "PKR")).toThrow(MoneyError);
  });

  it("refuses to mix currencies", () => {
    expect(() => add(money(100, "PKR"), money(100, "SAR"))).toThrow(MoneyError);
  });

  it("uses banker's rounding for percentages", () => {
    // 2.5% of 100 minor = 2.5 -> 2 (even); 2.5% of 300 = 7.5 -> 8 (even)
    expect(percentOf(money(100, "PKR"), 250).amountMinor).toBe(2);
    expect(percentOf(money(300, "PKR"), 250).amountMinor).toBe(8);
  });
});

describe("awb", () => {
  it("computes standard Luhn check digits", () => {
    expect(luhnCheckDigit("7992739871")).toBe(3);
  });

  it("round-trips format and parse", () => {
    const awb = formatAwb("PK", 1);
    expect(awb).toMatch(/^REPK\d{10}$/);
    expect(parseAwb(awb)).toEqual({ country: "PK", serial: 1 });
    expect(parseAwb(` ${awb.toLowerCase().slice(0, 6)}-${awb.slice(6)} `).serial).toBe(1);
  });

  it("catches a single-digit typo", () => {
    const awb = formatAwb("AE", 123_456_789);
    const last = Number(awb.at(-1));
    const typo = awb.slice(0, -1) + String((last + 1) % 10);
    expect(isValidAwb(typo)).toBe(false);
    expect(() => parseAwb(typo)).toThrow(AwbError);
  });

  it("rejects out-of-range serials", () => {
    expect(() => formatAwb("PK", 0)).toThrow(AwbError);
    expect(() => formatAwb("PK", 1_000_000_000)).toThrow(AwbError);
  });
});

describe("parcel state machine", () => {
  const goodProof: DeliveryProof = {
    photoId: "photo-1",
    gps: { lat: 33.6844, lng: 73.0479, accuracyM: 12 },
    verification: { method: "EMAIL_OTP", otpVerified: true },
  };

  it("allows the happy path", () => {
    expect(transition("BOOKED", "CONFIRMED", { attemptsMade: 0 }).ok).toBe(true);
    expect(transition("DEST_HUB", "OUT_FOR_DELIVERY", { attemptsMade: 0 }).ok).toBe(true);
    expect(
      transition("OUT_FOR_DELIVERY", "DELIVERED", { attemptsMade: 1, proof: goodProof }).ok,
    ).toBe(true);
  });

  it("never skips states", () => {
    const r = transition("BOOKED", "DELIVERED", { attemptsMade: 0, proof: goodProof });
    expect(r).toMatchObject({ ok: false, code: "ILLEGAL_TRANSITION" });
  });

  it("freezes terminal states", () => {
    expect(transition("DELIVERED", "RTO_INITIATED", { attemptsMade: 1 })).toMatchObject({
      ok: false,
      code: "TERMINAL_STATE",
    });
  });

  it("stops a fourth delivery attempt", () => {
    expect(transition("ATTEMPT_FAILED", "OUT_FOR_DELIVERY", { attemptsMade: 3 })).toMatchObject({
      ok: false,
      code: "MAX_ATTEMPTS_REACHED",
    });
  });

  it("requires a reason for exceptions", () => {
    expect(transition("OUT_FOR_DELIVERY", "ATTEMPT_FAILED", { attemptsMade: 1 })).toMatchObject({
      ok: false,
      code: "REASON_REQUIRED",
    });
  });

  it("requires full proof of delivery", () => {
    expect(transition("OUT_FOR_DELIVERY", "DELIVERED", { attemptsMade: 1 })).toMatchObject({
      ok: false,
      code: "PROOF_REQUIRED",
    });
    const unverified: DeliveryProof = {
      ...goodProof,
      verification: { method: "EMAIL_OTP", otpVerified: false },
    };
    expect(
      transition("OUT_FOR_DELIVERY", "DELIVERED", { attemptsMade: 1, proof: unverified }),
    ).toMatchObject({ ok: false, code: "PROOF_INVALID" });
    const vagueGps: DeliveryProof = { ...goodProof, gps: { lat: 33, lng: 73, accuracyM: 500 } };
    expect(
      transition("OUT_FOR_DELIVERY", "DELIVERED", { attemptsMade: 1, proof: vagueGps }),
    ).toMatchObject({ ok: false, code: "PROOF_INVALID" });
  });

  it("accepts the hub-call fallback when the buyer has no email", () => {
    const callProof: DeliveryProof = {
      ...goodProof,
      verification: { method: "HUB_CALL", callLogId: "call-9", receiverName: "Ahmed" },
    };
    expect(
      transition("OUT_FOR_DELIVERY", "DELIVERED", { attemptsMade: 1, proof: callProof }).ok,
    ).toBe(true);
  });
});

describe("rider wallet", () => {
  it("warns at 25,000 and locks at 30,000 PKR", () => {
    expect(riderCashStatus(money(24_999_99, "PKR"))).toBe("OK");
    expect(riderCashStatus(money(25_000_00, "PKR"))).toBe("WARN");
    expect(riderCashStatus(money(30_000_00, "PKR"))).toBe("LOCKED");
  });
});
