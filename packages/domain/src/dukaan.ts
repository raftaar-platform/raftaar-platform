/**
 * Dukaan OS (T-570, ADR 0045): pure rules for a shop's own stock. No Raftaar money here.
 * Stock is kept in an item's base unit (piece, kg, litre or metre). Moves are append-only and
 * signed: + adds stock, − removes it. Current stock = sum of moves.
 */

export const SHOP_UNITS = ["piece", "kg", "litre", "metre"] as const;
export type ShopUnit = (typeof SHOP_UNITS)[number];

/** How a move can be entered: in the base unit, or in a pack the shop buys or sells by. */
export const ENTRY_UNITS = ["base", "dozen", "carton", "gram", "ml", "cm"] as const;
export type EntryUnit = (typeof ENTRY_UNITS)[number];

export const MOVE_REASONS = [
  "opening",
  "purchase",
  "sale",
  "sale_return",
  "adjustment",
  "damaged",
] as const;
export type MoveReason = (typeof MOVE_REASONS)[number];

/** Reasons that can only add stock, only remove it, or either (a count adjustment). */
const ADDS: readonly MoveReason[] = ["opening", "purchase", "sale_return"];
const REMOVES: readonly MoveReason[] = ["sale", "damaged"];

export function isShopUnit(v: unknown): v is ShopUnit {
  return typeof v === "string" && (SHOP_UNITS as readonly string[]).includes(v);
}
export function isMoveReason(v: unknown): v is MoveReason {
  return typeof v === "string" && (MOVE_REASONS as readonly string[]).includes(v);
}
export function isEntryUnit(v: unknown): v is EntryUnit {
  return typeof v === "string" && (ENTRY_UNITS as readonly string[]).includes(v);
}

/** Which entry units make sense for an item's base unit. */
export function entryUnitsFor(unit: ShopUnit, piecesPerCarton: number | null): EntryUnit[] {
  if (unit === "piece")
    return piecesPerCarton && piecesPerCarton > 1 ? ["base", "dozen", "carton"] : ["base", "dozen"];
  if (unit === "kg") return ["base", "gram"];
  if (unit === "litre") return ["base", "ml"];
  return ["base", "cm"];
}

/** Quantity in the item's base unit, rounded to 3 decimals; null if the entry unit does not fit. */
export function toBaseQty(
  qty: number,
  entry: EntryUnit,
  unit: ShopUnit,
  piecesPerCarton: number | null = null,
): number | null {
  if (!Number.isFinite(qty) || qty <= 0) return null;
  if (!entryUnitsFor(unit, piecesPerCarton).includes(entry)) return null;
  const factor =
    entry === "base"
      ? 1
      : entry === "dozen"
        ? 12
        : entry === "carton"
          ? (piecesPerCarton ?? 0)
          : entry === "gram" || entry === "ml"
            ? 0.001
            : 0.01; // cm
  const base = Math.round(qty * factor * 1000) / 1000;
  if (base <= 0) return null;
  if (unit === "piece" && !Number.isInteger(base)) return null;
  return base;
}

/** The signed quantity stored for a move; `out` only matters for an adjustment. */
export function signedQty(reason: MoveReason, baseQty: number, out = false): number {
  if (ADDS.includes(reason)) return Math.abs(baseQty);
  if (REMOVES.includes(reason)) return -Math.abs(baseQty);
  return out ? -Math.abs(baseQty) : Math.abs(baseQty);
}

/** Server check: does the sign of a stored quantity match its reason? */
export function moveSignOk(reason: MoveReason, qty: number): boolean {
  if (!Number.isFinite(qty) || qty === 0) return false;
  if (ADDS.includes(reason)) return qty > 0;
  if (REMOVES.includes(reason)) return qty < 0;
  return true;
}

export interface StockMove {
  readonly itemId: string;
  readonly variantId: string | null;
  readonly qty: number;
}

/** Current stock per item (and per variant, key "item:variant"), rounded to 3 decimals. */
export function stockFromMoves(moves: readonly StockMove[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of moves) {
    for (const key of m.variantId ? [m.itemId, `${m.itemId}:${m.variantId}`] : [m.itemId]) {
      out.set(key, Math.round(((out.get(key) ?? 0) + m.qty) * 1000) / 1000);
    }
  }
  return out;
}

/** Low when at or below the shop's alert level (no level set = never low). Negative = count it. */
export function stockState(stock: number, lowLevel: number | null): "negative" | "low" | "ok" {
  if (stock < 0) return "negative";
  if (lowLevel !== null && lowLevel > 0 && stock <= lowLevel) return "low";
  return "ok";
}
