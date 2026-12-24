import { describe, expect, it } from "vitest";
import {
  addToCart,
  cartCodMinor,
  cartItemsMinor,
  CART_MAX_LINES,
  parseCart,
  setQty,
  type CartLine,
} from "./market-cart.js";

const shirt: CartLine = {
  listing: "l1",
  qty: 1,
  title: "Shirt",
  priceMinor: 99900,
  shopKey: "Ahmed|isb",
};
const mug: CartLine = {
  listing: "l2",
  qty: 2,
  title: "Mug",
  priceMinor: 50000,
  shopKey: "Ahmed|isb",
};
const cap: CartLine = {
  listing: "l3",
  qty: 1,
  title: "Cap",
  priceMinor: 30000,
  shopKey: "Bilal|isb",
};

describe("marketplace cart", () => {
  it("adds lines from one shop and merges the same listing", () => {
    const a = addToCart([], shirt);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const b = addToCart(a.lines, { ...shirt, qty: 2 });
    expect(b.ok && b.lines).toEqual([{ ...shirt, qty: 3 }]);
    const c = addToCart(a.lines, mug);
    expect(c.ok && c.lines.length).toBe(2);
    if (!c.ok) return;
    const d = addToCart(c.lines, { ...mug, qty: 1 });
    expect(d.ok && d.lines).toEqual([shirt, { ...mug, qty: 3 }]);
  });

  it("refuses another shop, bad quantities and a full cart", () => {
    expect(addToCart([shirt], cap)).toEqual({ ok: false, reason: "other_shop" });
    expect(addToCart([], { ...shirt, qty: 0 })).toEqual({ ok: false, reason: "qty" });
    expect(addToCart([shirt], { ...shirt, qty: 20 })).toEqual({ ok: false, reason: "qty" });
    expect(addToCart([], { ...shirt, qty: 21 })).toEqual({ ok: false, reason: "qty" });
    const full = Array.from({ length: CART_MAX_LINES }, (_, i) => ({ ...shirt, listing: `x${i}` }));
    expect(addToCart(full, { ...shirt, listing: "new" })).toEqual({ ok: false, reason: "full" });
  });

  it("sets and removes quantities, and totals in paisa", () => {
    expect(setQty([shirt, mug], "l2", 5)[1]?.qty).toBe(5);
    expect(setQty([shirt, mug], "l2", 0)).toEqual([shirt]);
    expect(setQty([shirt], "l1", 99)[0]?.qty).toBe(20);
    expect(cartItemsMinor([shirt, mug])).toBe(199900);
    expect(cartCodMinor(199900, 15000)).toBe(214900);
  });

  it("reads a stored cart defensively", () => {
    expect(parseCart(null)).toEqual([]);
    expect(parseCart([null, 7, shirt, { listing: 1 }, cap, mug])).toEqual([shirt, mug]);
    expect(parseCart([{ ...shirt, qty: 2.5 }])).toEqual([]);
  });
});
