import { describe, expect, it } from "vitest";
import {
  AwbError,
  canTransition,
  compare,
  formatAwb,
  formatMoney,
  isCurrencyCode,
  isValidAwb,
  luhnCheckDigit,
  money,
  MoneyError,
  moneyFromMajor,
  PARCEL_STATES,
  parseAwb,
  percentOf,
  subtract,
  TERMINAL_STATES,
  allowedNextStates,
  transition,
  type DeliveryProof,
} from "../src/index.js";

const proof = (over: Partial<DeliveryProof> = {}): DeliveryProof => ({
  photoId: "photo-1",
  gps: { lat: 33.6, lng: 73.0, accuracyM: 20 },
  verification: { method: "EMAIL_OTP", otpVerified: true },
  ...over,
});

describe("state machine (T-029)", () => {
  it("canTransition agrees with transition for every pair of states", () => {
    for (const from of PARCEL_STATES) {
      for (const to of PARCEL_STATES) {
        const ctx = { attemptsMade: 0, reasonCode: "R1", proof: proof() };
        const t = transition(from, to, ctx);
        const c = canTransition(from, to, ctx);
        expect(c.allowed).toBe(t.ok);
        if (!c.allowed && !t.ok) {
          expect(c.code).toBe(t.code);
          expect(c.reason).toBe(t.message);
        }
      }
    }
  });

  it("terminal states have no way out", () => {
    for (const s of TERMINAL_STATES) expect(allowedNextStates(s)).toHaveLength(0);
  });

  it("explains the reason in words", () => {
    const c = canTransition("BOOKED", "DELIVERED", { attemptsMade: 0 });
    expect(c).toMatchObject({ allowed: false, code: "ILLEGAL_TRANSITION" });
  });

  it("delivery without a photo is refused", () => {
    const r = transition("OUT_FOR_DELIVERY", "DELIVERED", {
      attemptsMade: 1,
      proof: proof({ photoId: "" }),
    });
    expect(r).toMatchObject({ ok: false, code: "PROOF_INVALID" });
  });

  it("rejects GPS outside the globe", () => {
    const r = transition("OUT_FOR_DELIVERY", "DELIVERED", {
      attemptsMade: 1,
      proof: proof({ gps: { lat: 91, lng: 0, accuracyM: 10 } }),
    });
    expect(r).toMatchObject({ ok: false, code: "PROOF_INVALID" });
  });

  it("hub-call proof needs a call log and receiver name", () => {
    const bad = transition("OUT_FOR_DELIVERY", "DELIVERED", {
      attemptsMade: 1,
      proof: proof({
        verification: { method: "HUB_CALL", callLogId: "call-1", receiverName: "  " },
      }),
    });
    expect(bad).toMatchObject({ ok: false, code: "PROOF_INVALID" });
    const noLog = transition("OUT_FOR_DELIVERY", "DELIVERED", {
      attemptsMade: 1,
      proof: proof({ verification: { method: "HUB_CALL", callLogId: "", receiverName: "Ahmed" } }),
    });
    expect(noLog).toMatchObject({ ok: false, code: "PROOF_INVALID" });
    const good = transition("OUT_FOR_DELIVERY", "DELIVERED", {
      attemptsMade: 1,
      proof: proof({
        verification: { method: "HUB_CALL", callLogId: "call-1", receiverName: "Ahmed" },
      }),
    });
    expect(good).toEqual({ ok: true, to: "DELIVERED" });
  });
});

describe("AWB generator (T-033)", () => {
  it("rejects text that is not an AWB at all", () => {
    expect(() => parseAwb("hello")).toThrow(AwbError);
  });

  it("rejects non-digit Luhn input", () => {
    expect(() => luhnCheckDigit("12a")).toThrow(AwbError);
  });

  it("10 million serials give 10 million different numbers (round trip proves no collisions)", () => {
    // formatAwb is injective iff parse(format(s)) === s for every s; checking that avoids
    // holding 10 million strings in memory.
    for (let s = 1; s <= 10_000_000; s++) {
      const awb = formatAwb("PK", s);
      if (s % 1_000_003 === 0) expect(parseAwb(awb).serial).toBe(s);
      const body = awb.slice(4, 13);
      if (Number(body) !== s) throw new Error(`collision or encoding error at ${s}`);
    }
  }, 120_000);

  it("catches every single mistyped digit", () => {
    for (const serial of [1, 18, 123_456_789, 999_999_999, 40_404_040]) {
      const awb = formatAwb("PK", serial);
      for (let i = 4; i < awb.length; i++) {
        for (let d = 0; d <= 9; d++) {
          if (String(d) === awb[i]) continue;
          const typo = awb.slice(0, i) + String(d) + awb.slice(i + 1);
          expect(isValidAwb(typo), typo).toBe(false);
        }
      }
    }
  });

  it("catches swapped neighbouring digits (except the known 0/9 Luhn blind spot)", () => {
    let caught = 0;
    let total = 0;
    for (let serial = 1; serial <= 20_000; serial += 7) {
      const awb = formatAwb("PK", serial);
      for (let i = 4; i < awb.length - 1; i++) {
        const a = awb.charAt(i);
        const b = awb.charAt(i + 1);
        if (a === b || (a === "0" && b === "9") || (a === "9" && b === "0")) continue;
        total++;
        const swapped = awb.slice(0, i) + b + a + awb.slice(i + 2);
        if (!isValidAwb(swapped)) caught++;
      }
    }
    expect(caught).toBe(total);
  });
});

describe("money helpers", () => {
  it("rounds fees above half up", () => {
    expect(percentOf(money(1_007, "PKR"), 100).amountMinor).toBe(10); // 10.07 -> 10
    expect(percentOf(money(1_070, "PKR"), 100).amountMinor).toBe(11); // 10.70 -> 11
  });
  it("knows supported currencies", () => {
    expect(isCurrencyCode("PKR")).toBe(true);
    expect(isCurrencyCode("XYZ")).toBe(false);
  });
  it("subtracts and compares in the same currency only", () => {
    expect(subtract(money(500, "PKR"), money(200, "PKR")).amountMinor).toBe(300);
    expect(compare(money(1, "PKR"), money(2, "PKR"))).toBe(-1);
    expect(() => subtract(money(1, "PKR"), money(1, "SAR"))).toThrow(MoneyError);
  });
  it("parses negative and rejects junk amounts", () => {
    expect(moneyFromMajor("-12.5", "PKR").amountMinor).toBe(-1250);
    expect(() => moneyFromMajor("12.345", "PKR")).toThrow(MoneyError);
  });
  it("formats for display", () => {
    expect(formatMoney(money(125_000, "PKR"))).toMatch(/Rs\s?1,250/);
  });
});
