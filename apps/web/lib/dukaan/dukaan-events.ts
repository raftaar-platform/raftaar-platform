/** Dukaan OS (T-570, T-571, ADR 0045): phone events and what the server returns. Shape checks only; the database checks the rules. */
import {
  BILL_MAX_LINES,
  BILL_NO_RE,
  isMoveReason,
  isPaymentMode,
  isShopUnit,
  type MoveReason,
  type PaymentMode,
  type ShopUnit,
} from "@raftaar/domain";

export const DUKAAN_EVENT_TYPES = [
  "item_upserted",
  "stock_moved",
  "bill_created",
  "bill_returned",
] as const;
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

export interface BillLinePayload {
  readonly line_id: string;
  readonly item_id: string;
  readonly variant_id: string | null;
  readonly name: string;
  readonly qty: number;
  readonly unit_price_minor: number;
  readonly discount_minor: number;
}
export interface BillPayload {
  readonly bill_id: string;
  readonly bill_no: string;
  readonly payment_mode: PaymentMode;
  readonly customer_name: string | null;
  readonly customer_phone: string | null;
  readonly subtotal_minor: number;
  readonly discount_minor: number;
  readonly total_minor: number;
  readonly lines: readonly BillLinePayload[];
}
export interface ReturnLinePayload {
  readonly line_id: string;
  readonly original_line_id: string;
  readonly qty: number;
  readonly amount_minor: number;
}
export interface ReturnPayload {
  readonly bill_id: string;
  readonly bill_no: string;
  readonly original_bill_id: string;
  readonly total_minor: number;
  readonly lines: readonly ReturnLinePayload[];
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
    }
  | {
      readonly client_event_id: string;
      readonly event_type: "bill_created";
      readonly client_created_at: string;
      readonly payload: BillPayload;
    }
  | {
      readonly client_event_id: string;
      readonly event_type: "bill_returned";
      readonly client_created_at: string;
      readonly payload: ReturnPayload;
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

const isId = (v: unknown): boolean => typeof v === "string" && UUID_RE.test(v);
const isMinor = (v: unknown): boolean => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isQty = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && v > 0;

function okLines(v: unknown, line: (l: Record<string, unknown>) => boolean): boolean {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.length <= BILL_MAX_LINES &&
    v.every((l) => Boolean(l) && typeof l === "object" && line(l as Record<string, unknown>))
  );
}
function okBill(p: Record<string, unknown>): boolean {
  return (
    isId(p.bill_id) &&
    typeof p.bill_no === "string" &&
    BILL_NO_RE.test(p.bill_no) &&
    isPaymentMode(p.payment_mode) &&
    isMinor(p.subtotal_minor) &&
    isMinor(p.discount_minor) &&
    isMinor(p.total_minor) &&
    okLines(
      p.lines,
      (l) =>
        isId(l.line_id) &&
        isId(l.item_id) &&
        (l.variant_id === null || l.variant_id === undefined || isId(l.variant_id)) &&
        isQty(l.qty) &&
        isMinor(l.unit_price_minor) &&
        isMinor(l.discount_minor),
    )
  );
}
function okReturn(p: Record<string, unknown>): boolean {
  return (
    isId(p.bill_id) &&
    typeof p.bill_no === "string" &&
    BILL_NO_RE.test(p.bill_no) &&
    isId(p.original_bill_id) &&
    isMinor(p.total_minor) &&
    okLines(
      p.lines,
      (l) => isId(l.line_id) && isId(l.original_line_id) && isQty(l.qty) && isMinor(l.amount_minor),
    )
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
    const bill = e.event_type === "bill_created" || e.event_type === "bill_returned";
    if (JSON.stringify(e.payload).length > (bill ? 20000 : 2000)) return null;
    const p = e.payload as Record<string, unknown>;
    const ok =
      e.event_type === "item_upserted"
        ? okItem(p)
        : e.event_type === "stock_moved"
          ? okMove(p)
          : e.event_type === "bill_created"
            ? okBill(p)
            : e.event_type === "bill_returned"
              ? okReturn(p)
              : false;
    if (!ok) return null;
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

/** Stock change still on the phone for one queued event (item id → signed base qty). */
export function pendingStockDelta(
  e: DukaanEvent,
  returnedItem: (lineId: string) => string | null,
): [string, number][] {
  if (e.event_type === "stock_moved") return [[e.payload.item_id, e.payload.qty]];
  if (e.event_type === "bill_created") return e.payload.lines.map((l) => [l.item_id, -l.qty]);
  if (e.event_type === "bill_returned")
    return e.payload.lines.flatMap((l) => {
      const item = returnedItem(l.original_line_id);
      return item ? [[item, l.qty] as [string, number]] : [];
    });
  return [];
}

export interface ShopBillLine {
  readonly id: string;
  readonly item_id: string;
  readonly name: string;
  readonly qty: number;
  readonly unit_price_minor: number;
  readonly discount_minor: number;
  readonly amount_minor: number;
  readonly original_line_id: string | null;
  readonly returned_qty: number;
}
export interface ShopBill {
  readonly id: string;
  readonly bill_no: string;
  readonly kind: "sale" | "return";
  readonly original_bill_id: string | null;
  readonly payment_mode: PaymentMode;
  readonly customer_name: string | null;
  readonly customer_phone: string | null;
  readonly subtotal_minor: number;
  readonly discount_minor: number;
  readonly total_minor: number;
  readonly client_created_at: string;
  readonly lines: readonly ShopBillLine[];
  /** Still on the phone, not yet accepted by the server. */
  readonly pending?: boolean;
}

export function parseShopBills(v: unknown): ShopBill[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    if (typeof r.id !== "string" || typeof r.bill_no !== "string") return [];
    if (r.kind !== "sale" && r.kind !== "return") return [];
    const lines = Array.isArray(r.lines) ? r.lines : [];
    return [
      {
        id: r.id,
        bill_no: r.bill_no,
        kind: r.kind,
        original_bill_id: typeof r.original_bill_id === "string" ? r.original_bill_id : null,
        payment_mode: r.payment_mode === "wallet" ? "wallet" : "cash",
        customer_name: typeof r.customer_name === "string" ? r.customer_name : null,
        customer_phone: typeof r.customer_phone === "string" ? r.customer_phone : null,
        subtotal_minor: num(r.subtotal_minor) ?? 0,
        discount_minor: num(r.discount_minor) ?? 0,
        total_minor: num(r.total_minor) ?? 0,
        client_created_at: String(r.client_created_at ?? ""),
        lines: lines.flatMap((y) => {
          const l = y && typeof y === "object" ? (y as Record<string, unknown>) : {};
          if (typeof l.id !== "string" || typeof l.item_id !== "string") return [];
          return [
            {
              id: l.id,
              item_id: l.item_id,
              name: String(l.name ?? ""),
              qty: num(l.qty) ?? 0,
              unit_price_minor: num(l.unit_price_minor) ?? 0,
              discount_minor: num(l.discount_minor) ?? 0,
              amount_minor: num(l.amount_minor) ?? 0,
              original_line_id: typeof l.original_line_id === "string" ? l.original_line_id : null,
              returned_qty: num(l.returned_qty) ?? 0,
            },
          ];
        }),
      },
    ];
  });
}
