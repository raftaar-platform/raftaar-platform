/** Seller payouts and the finance payout queue (T-140, FL-20). Parsing and text only. */
export interface SellerPayout {
  readonly id: string;
  readonly amountMinor: number;
  readonly status: "DRAFT" | "APPROVED" | "PAID";
  readonly dueBy: string;
  readonly paidAt: string | null;
  readonly txn: string | null;
  readonly fromLast4: string | null;
  readonly toLast4: string | null;
  readonly slipPath: string | null;
}

export interface QueuePayout {
  readonly id: string;
  readonly seller: string;
  readonly amountMinor: number;
  readonly status: "DRAFT" | "APPROVED";
  readonly dueBy: string;
  readonly overdue: boolean;
  readonly items: number;
  readonly account: {
    method: string;
    title: string;
    bank: string | null;
    last4: string;
    verified: boolean;
  } | null;
  readonly approvedByMe: boolean;
}

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] =>
  Array.isArray(v) ? v.filter((r): r is Row => Boolean(r) && typeof r === "object") : [];
const strOrNull = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

export function parseSellerPayouts(v: unknown): SellerPayout[] {
  return rows(v)
    .filter((r) => r.status === "DRAFT" || r.status === "APPROVED" || r.status === "PAID")
    .map((r) => ({
      id: String(r.id),
      amountMinor: Number(r.amount_minor) || 0,
      status: r.status as SellerPayout["status"],
      dueBy: String(r.due_by ?? ""),
      paidAt: strOrNull(r.paid_at),
      txn: strOrNull(r.txn),
      fromLast4: strOrNull(r.from_last4),
      toLast4: strOrNull(r.to_last4),
      slipPath: strOrNull(r.slip_path),
    }));
}

export function parseQueue(v: unknown): QueuePayout[] {
  return rows(v)
    .filter((r) => r.status === "DRAFT" || r.status === "APPROVED")
    .map((r) => {
      const a = r.account && typeof r.account === "object" ? (r.account as Row) : null;
      return {
        id: String(r.id),
        seller: String(r.seller ?? ""),
        amountMinor: Number(r.amount_minor) || 0,
        status: r.status as QueuePayout["status"],
        dueBy: String(r.due_by ?? ""),
        overdue: r.overdue === true,
        items: Number(r.items) || 0,
        account: a
          ? {
              method: String(a.method ?? ""),
              title: String(a.title ?? ""),
              bank: strOrNull(a.bank),
              last4: String(a.last4 ?? ""),
              verified: a.verified === true,
            }
          : null,
        approvedByMe: r.approved_by_me === true,
      };
    });
}

/** Bank transaction ID as finance types it: letters, digits and dashes, 4-40. */
export function cleanTxn(v: unknown): string | null {
  const s = String(v ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9-]{4,40}$/.test(s) ? s : null;
}
export function cleanLast4(v: unknown): string | null {
  const s = String(v ?? "")
    .trim()
    .toUpperCase();
  return /^[0-9A-Z]{4}$/.test(s) ? s : null;
}

export type PayError = "txn" | "last4" | "photo" | "maker_checker" | "not_approved" | "failed";
export function payErrorFrom(message: string): PayError {
  if (message.includes("MAKER_CHECKER")) return "maker_checker";
  if (message.includes("PAYOUT_NOT_APPROVED")) return "not_approved";
  if (message.includes("SLIP_PHOTO_MISSING")) return "photo";
  return "failed";
}

export const PAY_TEXT: Record<PayError, string> = {
  txn: "Enter the bank transaction ID (4-40 letters or digits)",
  last4: "Enter the last 4 of the Raftaar account the money was sent from",
  photo: "Add a photo of the payment slip",
  maker_checker: "The person who approved cannot also pay. Ask another finance person.",
  not_approved: "This payout is not approved yet",
  failed: "Could not save. Try again.",
};

export const SELLER_PAYOUT_TEXT = {
  en: {
    title: "Your payouts",
    none: "No payouts yet. A payout is made every morning at 6:00 when money is due.",
    status: { DRAFT: "Being prepared", APPROVED: "Approved, sending soon", PAID: "Sent" },
    due: "Due by",
    paid: "Sent on",
    txn: "Bank transaction",
    from: "From Raftaar account",
    to: "To your account",
    slip: "See payment slip",
  },
  ur: {
    title: "آپ کی ادائیگیاں",
    none: "ابھی کوئی ادائیگی نہیں۔ رقم واجب ہونے پر ہر صبح 6 بجے ادائیگی بنتی ہے۔",
    status: { DRAFT: "تیار ہو رہی ہے", APPROVED: "منظور، جلد بھیجی جائے گی", PAID: "بھیج دی گئی" },
    due: "آخری تاریخ",
    paid: "بھیجنے کی تاریخ",
    txn: "بینک ٹرانزیکشن",
    from: "رفتار اکاؤنٹ سے",
    to: "آپ کے اکاؤنٹ میں",
    slip: "ادائیگی کی سلپ دیکھیں",
  },
} as const;
