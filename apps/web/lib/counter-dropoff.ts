/** Seller drop-off at the counter (T-061). Pure helpers, tested. */

export interface DropoffRow {
  readonly awb: string;
  readonly ok: boolean;
  readonly error?: string;
  readonly state?: string;
}

export interface DropoffReceiptRef {
  readonly receiptNo: number;
  readonly seller: string;
  readonly count: number;
}

export interface DropoffReceipt {
  readonly receiptNo: number;
  readonly at: string;
  readonly awbs: readonly string[];
  readonly seller: string;
  readonly node: string;
  readonly city: string;
  readonly takenBy: string;
}

/** Drop-off receipt number as printed and emailed: RXD-000042. */
export function dropoffLabel(n: number): string {
  return `RXD-${String(n).padStart(6, "0")}`;
}

/** "RXD-000042" or "42" → 42; anything else → null. */
export function parseDropoffNo(v: string): number | null {
  const m = /^(?:RXD-)?0*([1-9][0-9]{0,11})$/i.exec(v.trim());
  return m ? Number(m[1]) : null;
}

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

export function parseDropoffResult(v: unknown): {
  rows: DropoffRow[];
  receipts: DropoffReceiptRef[];
} {
  const o = rec(v);
  const rows = (Array.isArray(o.rows) ? o.rows : []).flatMap((x) => {
    const r = rec(x);
    if (typeof r.awb !== "string") return [];
    return [
      {
        awb: r.awb,
        ok: r.ok === true,
        ...(typeof r.error === "string" ? { error: r.error } : {}),
        ...(typeof r.state === "string" ? { state: r.state } : {}),
      },
    ];
  });
  const receipts = (Array.isArray(o.receipts) ? o.receipts : []).flatMap((x) => {
    const r = rec(x);
    const n = Number(r.receipt_no);
    if (!Number.isInteger(n) || n < 1) return [];
    return [
      {
        receiptNo: n,
        seller: typeof r.seller === "string" ? r.seller : "",
        count: Number.isInteger(r.count) ? Number(r.count) : 0,
      },
    ];
  });
  return { rows, receipts };
}

export function parseDropoffReceipt(v: unknown): DropoffReceipt | null {
  const o = rec(v);
  const n = Number(o.receipt_no);
  if (!Number.isInteger(n) || typeof o.at !== "string" || !Array.isArray(o.awbs)) return null;
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  return {
    receiptNo: n,
    at: s("at"),
    awbs: o.awbs.filter((a): a is string => typeof a === "string"),
    seller: s("seller"),
    node: s("node"),
    city: s("city"),
    takenBy: s("taken_by"),
  };
}

/** Database error code → message key shown to counter staff. */
export type DropoffRowError = "not_found" | "walk_in" | "not_waiting" | "other";

export function dropoffRowError(code: string | undefined): DropoffRowError {
  if (code === "NOT_FOUND") return "not_found";
  if (code === "NOT_A_SELLER_PARCEL") return "walk_in";
  if (code === "NOT_WAITING_FOR_PICKUP") return "not_waiting";
  return "other";
}

export const DROPOFF_TEXT = {
  en: {
    title: "Seller drop-off",
    hint: "Scan the labels of parcels a seller brought to the counter. They are received here and leave with the next dispatch.",
    scan: "Scan or type tracking numbers (one per line)",
    count: (n: number) => `${n} ready to receive`,
    invalid: (n: number) => `${n} not a tracking number`,
    receive: "Receive parcels",
    receiving: "Receiving…",
    received: "Received",
    refused: "Not received",
    receipts: "Drop-off receipts",
    print: "Print receipt",
    failed: "Could not receive the parcels. Check your connection and try again.",
    errors: {
      not_found: "No parcel with this number",
      walk_in: "Walk-in parcel — not a seller drop-off",
      not_waiting: "Already with us or on the way",
      other: "Could not receive",
    } satisfies Record<DropoffRowError, string>,
    receipt: "Drop-off receipt",
    seller: "Seller",
    outlet: "Outlet",
    date: "Date",
    takenBy: "Received by",
    parcels: "Parcels",
    note: "Parcels are charged on delivery as per your seller account.",
    back: "Back to counter",
  },
  ur: {
    title: "سیلر ڈراپ آف",
    hint: "سیلر جو پارسل کاؤنٹر پر لائے ہیں ان کے لیبل اسکین کریں۔ یہ یہیں وصول ہوں گے اور اگلی روانگی میں جائیں گے۔",
    scan: "ٹریکنگ نمبر اسکین کریں یا لکھیں (ہر لائن میں ایک)",
    count: (n: number) => `${n} وصولی کے لیے تیار`,
    invalid: (n: number) => `${n} درست ٹریکنگ نمبر نہیں`,
    receive: "پارسل وصول کریں",
    receiving: "وصول ہو رہے ہیں…",
    received: "وصول ہو گیا",
    refused: "وصول نہیں ہوا",
    receipts: "ڈراپ آف رسیدیں",
    print: "رسید پرنٹ کریں",
    failed: "پارسل وصول نہیں ہو سکے۔ انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔",
    errors: {
      not_found: "اس نمبر کا کوئی پارسل نہیں",
      walk_in: "واک اِن پارسل — سیلر ڈراپ آف نہیں",
      not_waiting: "پہلے سے ہمارے پاس یا راستے میں ہے",
      other: "وصول نہیں ہو سکا",
    } satisfies Record<DropoffRowError, string>,
    receipt: "ڈراپ آف رسید",
    seller: "سیلر",
    outlet: "آؤٹ لیٹ",
    date: "تاریخ",
    takenBy: "وصول کنندہ",
    parcels: "پارسل",
    note: "پارسل کی فیس آپ کے سیلر اکاؤنٹ کے مطابق ڈیلیوری پر لگے گی۔",
    back: "کاؤنٹر پر واپس",
  },
} as const;
