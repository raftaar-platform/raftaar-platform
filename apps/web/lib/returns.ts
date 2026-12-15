/** Returns to seller screen (T-136, FL-17). Pure helpers and EN/UR text; rules in domain. */
import { type RtoReason, type RtoSla, rtoSla } from "@raftaar/domain";

export interface ReturnRow {
  readonly awb: string;
  readonly sellerId: string;
  readonly seller: string;
  readonly reason: string | null;
  readonly startedAt: Date;
  readonly batch: string | null;
  readonly sla: RtoSla;
}

export function parseReturns(v: unknown, now: Date): ReturnRow[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .map((r) => {
      const startedAt = new Date(String(r.started_at ?? ""));
      return {
        awb: String(r.awb ?? ""),
        sellerId: String(r.seller_id ?? ""),
        seller: String(r.seller ?? "—"),
        reason: typeof r.reason === "string" ? r.reason : null,
        startedAt,
        batch: typeof r.batch === "string" ? r.batch : null,
        sla: rtoSla(Number.isNaN(startedAt.getTime()) ? now : startedAt, now),
      };
    })
    .filter((r) => r.awb && r.sellerId);
}

export interface SellerGroup {
  readonly sellerId: string;
  readonly seller: string;
  readonly rows: readonly ReturnRow[];
  readonly unbatched: number;
}

/** One group per seller, the group with the oldest return first. */
export function groupBySeller(rows: readonly ReturnRow[]): SellerGroup[] {
  const by = new Map<string, ReturnRow[]>();
  for (const r of [...rows].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())) {
    by.set(r.sellerId, [...(by.get(r.sellerId) ?? []), r]);
  }
  return [...by.entries()].map(([sellerId, list]) => ({
    sellerId,
    seller: list[0]?.seller ?? "—",
    rows: list,
    unbatched: list.filter((r) => !r.batch).length,
  }));
}

export type ReturnError =
  | "not_staff"
  | "reason"
  | "awb"
  | "not_returnable"
  | "not_here"
  | "nothing"
  | "name"
  | "already"
  | "failed";

export function returnError(m: string | null | undefined): ReturnError {
  const s = m ?? "";
  if (s.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (s.includes("RTO_REASON")) return "reason";
  if (s.includes("AWB_NOT_FOUND")) return "awb";
  if (s.includes("NOT_RETURNABLE")) return "not_returnable";
  if (s.includes("PARCEL_NOT_IN_THIS_HUB")) return "not_here";
  if (s.includes("NOTHING_TO_BATCH")) return "nothing";
  if (s.includes("RECEIVER_NAME")) return "name";
  if (s.includes("BATCH_ALREADY_HANDED_OVER")) return "already";
  return "failed";
}

export const RETURN_TEXT = {
  en: {
    title: "Returns to seller",
    back: "Back to hub",
    start: "Start a return",
    awb: "Tracking number",
    reason: "Reason",
    startBtn: "Start return",
    reasons: {
      ATTEMPTS_EXHAUSTED: "3 attempts failed",
      REFUSED: "Buyer refused",
      SELLER_REQUEST: "Seller asked",
      BAD_ADDRESS: "Address not found",
      DAMAGED_PACKING: "Packing damaged",
      OTHER: "Other",
    } as Record<RtoReason, string>,
    waiting: "Waiting to go back (48-hour limit)",
    none: "No returns waiting.",
    makeBatch: (n: number) => `Make return batch (${n})`,
    receivedBy: "Received by (name)",
    handOver: (code: string) => `Hand over ${code}`,
    hoursLeft: (h: number) => (h >= 0 ? `${h} h left` : `${-h} h late`),
    started: "Return started",
    batched: (code: string) => `Batch ${code}`,
    handed: (n: number) => `${n} parcels handed back`,
    errors: {
      not_staff: "You do not work at this hub",
      reason: "Choose a reason",
      awb: "No parcel with this tracking number",
      not_returnable: "This parcel cannot be returned from its current step",
      not_here: "This parcel is not at this hub",
      nothing: "No new returns for this seller",
      name: "Write the receiver's name",
      already: "Already handed over",
      failed: "Could not save. Try again.",
    } as Record<ReturnError, string>,
  },
  ur: {
    title: "سیلر کو واپسی",
    back: "ہب پر واپس",
    start: "واپسی شروع کریں",
    awb: "ٹریکنگ نمبر",
    reason: "وجہ",
    startBtn: "واپسی شروع کریں",
    reasons: {
      ATTEMPTS_EXHAUSTED: "3 کوششیں ناکام",
      REFUSED: "خریدار نے انکار کیا",
      SELLER_REQUEST: "سیلر نے کہا",
      BAD_ADDRESS: "پتہ نہیں ملا",
      DAMAGED_PACKING: "پیکنگ خراب",
      OTHER: "دیگر",
    } as Record<RtoReason, string>,
    waiting: "واپسی کے منتظر (48 گھنٹے کی حد)",
    none: "کوئی واپسی منتظر نہیں۔",
    makeBatch: (n: number) => `واپسی بیچ بنائیں (${n})`,
    receivedBy: "وصول کنندہ (نام)",
    handOver: (code: string) => `${code} حوالے کریں`,
    hoursLeft: (h: number) => (h >= 0 ? `${h} گھنٹے باقی` : `${-h} گھنٹے تاخیر`),
    started: "واپسی شروع ہو گئی",
    batched: (code: string) => `بیچ ${code}`,
    handed: (n: number) => `${n} پارسل واپس کر دیے`,
    errors: {
      not_staff: "آپ اس ہب پر کام نہیں کرتے",
      reason: "وجہ منتخب کریں",
      awb: "اس ٹریکنگ نمبر کا پارسل نہیں ملا",
      not_returnable: "یہ پارسل موجودہ مرحلے سے واپس نہیں ہو سکتا",
      not_here: "یہ پارسل اس ہب میں نہیں",
      nothing: "اس سیلر کی کوئی نئی واپسی نہیں",
      name: "وصول کنندہ کا نام لکھیں",
      already: "پہلے ہی حوالے ہو چکا",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Record<ReturnError, string>,
  },
} as const;
