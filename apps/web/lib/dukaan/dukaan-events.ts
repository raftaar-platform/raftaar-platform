/** Dukaan OS (T-570, ADR 0045): phone events and what the server returns. Shape checks only; the database checks the rules. */
import { isMoveReason, isShopUnit, type MoveReason, type ShopUnit } from "@raftaar/domain";

export const DUKAAN_EVENT_TYPES = ["item_upserted", "stock_moved"] as const;
export type DukaanEventType = (typeof DUKAAN_EVENT_TYPES)[number];

export interface ItemPayload {
  readonly item_id: string;
  readonly name_ur: string | null;
  readonly name_en: string | null;
  readonly unit: ShopUnit;
  readonly pieces_per_carton: number | null;
  readonly barcode: string | null;
  readonly buy_price_minor: number | null;
  readonly sell_price_minor: number | null;
  readonly low_stock_level: number | null;
}
export interface MovePayload {
  readonly item_id: string;
  readonly variant_id: string | null;
  readonly qty: number;
  readonly reason: MoveReason;
  readonly note: string | null;
}

export type DukaanEvent =
  | {
      readonly client_event_id: string;
      readonly event_type: "item_upserted";
      readonly client_created_at: string;
      readonly payload: ItemPayload;
    }
  | {
      readonly client_event_id: string;
      readonly event_type: "stock_moved";
      readonly client_created_at: string;
      readonly payload: MovePayload;
    };

export interface DukaanOutcome {
  readonly client_event_id: string;
  readonly status: "APPLIED" | "REJECTED";
  readonly error: string | null;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function okItem(p: Record<string, unknown>): boolean {
  return typeof p.item_id === "string" && UUID_RE.test(p.item_id) && isShopUnit(p.unit);
}
function okMove(p: Record<string, unknown>): boolean {
  return (
    typeof p.item_id === "string" &&
    UUID_RE.test(p.item_id) &&
    (p.variant_id === null ||
      p.variant_id === undefined ||
      (typeof p.variant_id === "string" && UUID_RE.test(p.variant_id))) &&
    typeof p.qty === "number" &&
    Number.isFinite(p.qty) &&
    p.qty !== 0 &&
    isMoveReason(p.reason)
  );
}

/** What a phone may send: up to 100 well-formed events. Anything else is refused whole. */
export function validDukaanEvents(v: unknown): DukaanEvent[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > 100) return null;
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const e = x as Record<string, unknown>;
    if (typeof e.client_event_id !== "string" || !UUID_RE.test(e.client_event_id)) return null;
    if (
      typeof e.client_created_at !== "string" ||
      !Number.isFinite(Date.parse(e.client_created_at))
    )
      return null;
    if (!e.payload || typeof e.payload !== "object" || Array.isArray(e.payload)) return null;
    if (JSON.stringify(e.payload).length > 2000) return null;
    const p = e.payload as Record<string, unknown>;
    if (
      e.event_type === "item_upserted"
        ? !okItem(p)
        : e.event_type === "stock_moved"
          ? !okMove(p)
          : true
    )
      return null;
  }
  return v as DukaanEvent[];
}

export function parseDukaanOutcomes(v: unknown): DukaanOutcome[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    if (typeof r.client_event_id !== "string") return [];
    if (r.status !== "APPLIED" && r.status !== "REJECTED") return [];
    return [
      {
        client_event_id: r.client_event_id,
        status: r.status,
        error: typeof r.error === "string" ? r.error : null,
      },
    ];
  });
}

/** Rupees typed by the shopkeeper → paisa; blank → null; nonsense → undefined (show an error). */
export function rupeesToMinor(s: string): number | null | undefined {
  const t = s.trim().replace(/,/g, "");
  if (!t) return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}

export interface ShopItem {
  readonly id: string;
  readonly name_ur: string | null;
  readonly name_en: string | null;
  readonly unit: ShopUnit;
  readonly pieces_per_carton: number | null;
  readonly barcode: string | null;
  readonly buy_price_minor: number | null;
  readonly sell_price_minor: number | null;
  readonly low_stock_level: number | null;
  readonly stock: number;
}
export interface MyShop {
  readonly shop: {
    readonly id: string;
    readonly name: string;
    readonly city: string | null;
    readonly role: "owner" | "staff";
    readonly seller_linked: boolean;
  };
  readonly items: readonly ShopItem[];
}

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null;

export function parseMyShop(v: unknown): MyShop | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { shop?: Record<string, unknown>; items?: unknown };
  if (!o.shop || typeof o.shop.id !== "string") return null;
  const items = Array.isArray(o.items) ? o.items : [];
  return {
    shop: {
      id: o.shop.id,
      name: String(o.shop.name ?? ""),
      city: typeof o.shop.city === "string" ? o.shop.city : null,
      role: o.shop.role === "owner" ? "owner" : "staff",
      seller_linked: o.shop.seller_linked === true,
    },
    items: items.flatMap((x) => {
      const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      if (typeof r.id !== "string" || !isShopUnit(r.unit)) return [];
      return [
        {
          id: r.id,
          name_ur: typeof r.name_ur === "string" ? r.name_ur : null,
          name_en: typeof r.name_en === "string" ? r.name_en : null,
          unit: r.unit,
          pieces_per_carton: num(r.pieces_per_carton),
          barcode: typeof r.barcode === "string" ? r.barcode : null,
          buy_price_minor: num(r.buy_price_minor),
          sell_price_minor: num(r.sell_price_minor),
          low_stock_level: num(r.low_stock_level),
          stock: num(r.stock) ?? 0,
        },
      ];
    }),
  };
}
