import { describe, expect, it } from "vitest";
import { isUrduText, parsePriceMinor, shopListingProblem, shopShareText } from "./local-shop.js";

describe("local shop listings (T-568)", () => {
  it("parses prices typed on a phone", () => {
    expect(parsePriceMinor("1,250")).toBe(125_000);
    expect(parsePriceMinor("Rs 1250")).toBe(125_000);
    expect(parsePriceMinor("۱۲۵۰")).toBe(125_000);
    expect(parsePriceMinor("1250 روپے")).toBe(125_000);
    expect(parsePriceMinor("99.5")).toBe(9_950);
    expect(parsePriceMinor("0.5")).toBeNull();
    expect(parsePriceMinor("600000")).toBeNull();
    expect(parsePriceMinor("abc")).toBeNull();
    expect(parsePriceMinor("")).toBeNull();
  });

  it("detects Urdu titles", () => {
    expect(isUrduText("سوتی قمیض")).toBe(true);
    expect(isUrduText("Cotton shirt")).toBe(false);
  });

  it("requires title, price and 1-3 photos", () => {
    const ok = { title: "Cotton shirt", priceMinor: 120_000, photoCount: 1 };
    expect(shopListingProblem(ok)).toBeNull();
    expect(shopListingProblem({ ...ok, title: "ab" })).toBe("title");
    expect(shopListingProblem({ ...ok, priceMinor: null })).toBe("price");
    expect(shopListingProblem({ ...ok, photoCount: 0 })).toBe("photos");
    expect(shopListingProblem({ ...ok, photoCount: 4 })).toBe("photos");
    expect(shopListingProblem({ ...ok, details: "x".repeat(2001) })).toBe("description");
  });

  it("builds share text in both languages", () => {
    expect(shopShareText("ur", "احمد اسٹور", "https://x.test/shop/1")).toContain("احمد اسٹور");
    expect(shopShareText("en", "Ahmed Store", "https://x.test/shop/1")).toContain(
      "https://x.test/shop/1",
    );
  });
});
