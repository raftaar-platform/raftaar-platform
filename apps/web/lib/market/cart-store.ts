// T-562: the buyer's cart lives in this browser only (no account needed). Reads and writes are
// wrapped because storage can be missing or full (private mode, old phones).
import { parseCart, type CartLine } from "@raftaar/domain";
import { CART_KEY } from "./cart-text";

export function loadCart(): CartLine[] {
  try {
    return parseCart(JSON.parse(window.localStorage.getItem(CART_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveCart(lines: readonly CartLine[]): void {
  try {
    if (lines.length === 0) window.localStorage.removeItem(CART_KEY);
    else window.localStorage.setItem(CART_KEY, JSON.stringify(lines));
  } catch {
    /* storage unavailable: the cart lasts for this page only */
  }
}

/** A fresh id for one checkout attempt, so a double tap or retry cannot order twice. */
export function newCheckoutKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return `mkt-${c.randomUUID()}`;
  return `mkt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
