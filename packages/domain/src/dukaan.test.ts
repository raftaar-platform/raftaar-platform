import { describe, expect, it } from "vitest";
import {
  entryUnitsFor,
  isEntryUnit,
  isMoveReason,
  isShopUnit,
  moveSignOk,
  signedQty,
  stockFromMoves,
  stockState,
  toBaseQty,
} from "./dukaan";

describe("Dukaan OS stock rules (T-570)", () => {
  it("converts packs to the base unit", () => {
    expect(toBaseQty(2, "dozen", "piece")).toBe(24);
    expect(toBaseQty(3, "carton", "piece", 24)).toBe(72);
    expect(toBaseQty(250, "gram", "kg")).toBe(0.25);
    expect(toBaseQty(1500, "ml", "litre")).toBe(1.5);
    expect(toBaseQty(150, "cm", "metre")).toBe(1.5);
  });
  it("refuses units that do not fit, zero, negatives and part pieces", () => {
    expect(toBaseQty(1, "carton", "piece", null)).toBeNull();
    expect(toBaseQty(1, "gram", "piece")).toBeNull();
    expect(toBaseQty(0, "base", "kg")).toBeNull();
    expect(toBaseQty(-1, "base", "kg")).toBeNull();
    expect(toBaseQty(1.5, "base", "piece")).toBeNull();
    expect(entryUnitsFor("piece", 24)).toContain("carton");
  });
  it("signs moves by reason", () => {
    expect(signedQty("purchase", 5)).toBe(5);
    expect(signedQty("sale", 5)).toBe(-5);
    expect(signedQty("damaged", 2)).toBe(-2);
    expect(signedQty("adjustment", 3, true)).toBe(-3);
    expect(moveSignOk("sale", 4)).toBe(false);
    expect(moveSignOk("opening", 4)).toBe(true);
    expect(moveSignOk("adjustment", -1)).toBe(true);
    expect(moveSignOk("adjustment", 0)).toBe(false);
  });
  it("sums stock per item and variant; can go negative", () => {
    const s = stockFromMoves([
      { itemId: "a", variantId: null, qty: 10 },
      { itemId: "a", variantId: "m", qty: 4 },
      { itemId: "a", variantId: "m", qty: -6 },
      { itemId: "b", variantId: null, qty: 0.25 },
      { itemId: "b", variantId: null, qty: 0.1 },
    ]);
    expect(s.get("a")).toBe(8);
    expect(s.get("a:m")).toBe(-2);
    expect(s.get("b")).toBe(0.35);
    expect(stockState(-2, 5)).toBe("negative");
    expect(stockState(5, 5)).toBe("low");
    expect(stockState(6, 5)).toBe("ok");
    expect(stockState(0, null)).toBe("ok");
  });
  it("checks names from the phone", () => {
    expect(isShopUnit("kg")).toBe(true);
    expect(isShopUnit("tola")).toBe(false);
    expect(isMoveReason("sale")).toBe(true);
    expect(isMoveReason(3)).toBe(false);
    expect(isEntryUnit("dozen")).toBe(true);
    expect(isEntryUnit("box")).toBe(false);
    expect(entryUnitsFor("piece", null)).toEqual(["base", "dozen"]);
    expect(entryUnitsFor("litre", null)).toEqual(["base", "ml"]);
    expect(entryUnitsFor("metre", null)).toEqual(["base", "cm"]);
    expect(toBaseQty(Number.NaN, "base", "kg")).toBeNull();
    expect(toBaseQty(0.0001, "gram", "kg")).toBeNull();
    expect(toBaseQty(2, "base", "kg")).toBe(2);
  });
});
