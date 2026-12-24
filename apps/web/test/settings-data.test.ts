import { describe, expect, it } from "vitest";
import {
  isSettingsError,
  parseSettings,
  settingsErrorFrom,
  toLocalMobile,
} from "../lib/staff/settings-data";

describe("seller settings", () => {
  it("reads the database answer and never needs an account number", () => {
    const s = parseSettings({
      seller: "s1",
      ref: "RXS-000001",
      business_name: "Sample Shop",
      city: "Islamabad",
      pickup_address: "Shop 1",
      phone: "+923001234567",
      kyc_status: "approved",
      risk_tier: "B",
      cod_limit_minor: 2000000,
      payout_paused: true,
      payout: { method: "raast", title: "Sample", bank: null, last4: "1234", verified: false },
    });
    expect(s?.codLimitMinor).toBe(2_000_000);
    expect(s?.payout?.last4).toBe("1234");
    expect(s?.payoutPaused).toBe(true);
    expect(parseSettings(null)).toBeNull();
    expect(parseSettings({})).toBeNull();
    expect(parseSettings({ seller: "s1", payout: null })?.payout).toBeNull();
  });

  it("shows the phone the way it was typed", () => {
    expect(toLocalMobile("+923001234567")).toBe("03001234567");
    expect(toLocalMobile("")).toBe("");
  });

  it("maps refusals to messages, never raw text", () => {
    expect(settingsErrorFrom("BAD_IBAN")).toBe("payout");
    expect(settingsErrorFrom("KYC_LOCKED: details cannot change")).toBe("locked");
    expect(settingsErrorFrom("anything else")).toBe("failed");
    expect(isSettingsError("phone")).toBe(true);
    expect(isSettingsError("drop")).toBe(false);
  });
});
