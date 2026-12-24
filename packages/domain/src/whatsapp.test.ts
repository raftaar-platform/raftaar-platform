import { describe, expect, it } from "vitest";
import { pkWhatsAppNumber, riderOnTheWayText, whatsAppLink } from "./whatsapp";

describe("pkWhatsAppNumber", () => {
  it("normalises the common ways a Pakistani mobile is written", () => {
    expect(pkWhatsAppNumber("+923001234567")).toBe("923001234567");
    expect(pkWhatsAppNumber("03001234567")).toBe("923001234567");
    expect(pkWhatsAppNumber("0300-123 4567")).toBe("923001234567");
    expect(pkWhatsAppNumber("00923001234567")).toBe("923001234567");
    expect(pkWhatsAppNumber("3001234567")).toBe("923001234567");
  });
  it("refuses landlines, foreign and short numbers", () => {
    expect(pkWhatsAppNumber("0423456789")).toBeNull();
    expect(pkWhatsAppNumber("+971501234567")).toBeNull();
    expect(pkWhatsAppNumber("0300123")).toBeNull();
    expect(pkWhatsAppNumber("")).toBeNull();
  });
});

describe("riderOnTheWayText", () => {
  it("names the rider and the tracking number in Urdu", () => {
    const t = riderOnTheWayText("ur", "REPK123", "Ahmed");
    expect(t).toContain("Ahmed");
    expect(t).toContain("REPK123");
    expect(t).toContain("رائیڈر");
  });
  it("works without a rider name", () => {
    expect(riderOnTheWayText("en", "REPK123")).toBe(
      "Assalam o Alaikum! This is your Raftaar Express rider. I am on the way with your parcel REPK123. Please keep your phone close.",
    );
    expect(riderOnTheWayText("ur", "REPK123", "  ")).not.toContain("میں  ،");
  });
});

describe("whatsAppLink", () => {
  it("builds an encoded wa.me link", () => {
    expect(whatsAppLink("03001234567", "a b&c")).toBe("https://wa.me/923001234567?text=a%20b%26c");
  });
  it("is null for a number WhatsApp cannot use", () => {
    expect(whatsAppLink("042111222", "hi")).toBeNull();
  });
});
