/**
 * Close day and bank deposit at an outlet or hub (T-143 step 5, ADR 0016-0018).
 * The database checks staff, amounts and slips again; this only turns its answers into words.
 */

export type CashError =
  | "count"
  | "amount"
  | "slip"
  | "photo"
  | "short"
  | "more_than_held"
  | "slip_used"
  | "not_staff"
  | "failed";

export interface CashFailure {
  readonly error: CashError;
  /** Amount short in paisa, when the database refused a short close. */
  readonly shortMinor?: number | undefined;
}

/** Map a database error (message + hint) to a message key. */
export function cashErrorFrom(
  message: string | null | undefined,
  hint?: string | null,
): CashFailure {
  const m = message ?? "";
  if (m.includes("CASH_SHORT_DAY_STAYS_OPEN")) {
    const n = /short_minor=(\d+)/.exec(hint ?? "")?.[1];
    return { error: "short", shortMinor: n ? Number(n) : undefined };
  }
  if (m.includes("NOT_STAFF_AT_THIS_NODE")) return { error: "not_staff" };
  if (m.includes("MORE_THAN_CASH_HELD")) return { error: "more_than_held" };
  if (m.includes("SLIP_ALREADY_USED")) return { error: "slip_used" };
  if (m.includes("SLIP_REQUIRED")) return { error: "slip" };
  if (m.includes("SLIP_PHOTO_MISSING")) return { error: "photo" };
  if (m.includes("COUNT_REQUIRED")) return { error: "count" };
  return { error: "failed" };
}

/** Whole rupees typed by staff (commas allowed) to paisa; null when not a whole amount. */
export function countedToMinor(v: unknown): number | null {
  const s = String(v ?? "")
    .trim()
    .replace(/,/g, "");
  if (!/^\d{1,9}$/.test(s)) return null;
  return Number(s) * 100;
}

/** Bank slip or transaction number as the database stores it, or null when too short or odd. */
export function cleanSlip(v: unknown): string | null {
  const s = String(v ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9-]{4,60}$/.test(s) ? s : null;
}

/** Rs with thousands separators, no paisa (cash is counted in whole rupees). */
export function rs(minor: number): string {
  return `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
}

export const CASH_TEXT = {
  en: {
    title: "Cash: close day and bank deposit",
    back: "Back to counter",
    node: "Outlet / hub",
    held: "Cash that should be in the drawer",
    depositedToday: "Deposited in the bank today",
    lastDeposit: "Last bank deposit",
    never: "None yet",
    closedTitle: "Day closed",
    closedBalanced: "Count matched. Well done.",
    closedOver: "Extra cash noted for finance to check.",
    closeTitle: "Close the day",
    closeHint:
      "Count every note in the drawer, including COD handed in by riders. The day closes only when the full amount is there.",
    counted: "Cash counted (Rs)",
    note: "Note (only if there is extra cash)",
    closeSubmit: "Close the day",
    depositTitle: "Bank deposit",
    depositHint: "Deposit the day's cash in the company account and enter the slip number.",
    amount: "Amount deposited (Rs)",
    slip: "Bank slip / transaction number",
    slipPhoto: "Photo of the slip or Raast receipt",
    depositSubmit: "Save deposit",
    working: "Saving…",
    saved: "Saved.",
    errors: {
      count: "Enter the cash you counted, in whole rupees",
      amount: "Enter the amount deposited, in whole rupees",
      slip: "Enter the bank slip or transaction number",
      photo: "Take a clear photo of the deposit slip",
      short: "Cash is short. The day cannot close until the full amount is in the drawer.",
      more_than_held: "That is more than the cash held here",
      slip_used: "This slip number is already used",
      not_staff: "You do not work at this outlet",
      failed: "Could not save. Try again.",
    },
    shortBy: "Short by",
  },
  ur: {
    title: "کیش: دن بند کریں اور بینک ڈپازٹ",
    back: "کاؤنٹر پر واپس",
    node: "آؤٹ لیٹ / ہب",
    held: "دراز میں ہونے والا کیش",
    depositedToday: "آج بینک میں جمع",
    lastDeposit: "آخری بینک ڈپازٹ",
    never: "ابھی کوئی نہیں",
    closedTitle: "دن بند ہو گیا",
    closedBalanced: "گنتی پوری نکلی۔ شاباش۔",
    closedOver: "زائد کیش فنانس کی جانچ کے لیے درج ہو گیا۔",
    closeTitle: "دن بند کریں",
    closeHint:
      "دراز کا ہر نوٹ گنیں، رائیڈرز کا جمع کرایا COD بھی۔ دن تبھی بند ہوگا جب پوری رقم موجود ہو۔",
    counted: "گنا ہوا کیش (روپے)",
    note: "نوٹ (صرف اگر کیش زیادہ ہو)",
    closeSubmit: "دن بند کریں",
    depositTitle: "بینک ڈپازٹ",
    depositHint: "دن کا کیش کمپنی اکاؤنٹ میں جمع کرائیں اور سلپ نمبر لکھیں۔",
    amount: "جمع کی گئی رقم (روپے)",
    slip: "بینک سلپ / ٹرانزیکشن نمبر",
    slipPhoto: "سلپ یا راست رسید کی تصویر",
    depositSubmit: "ڈپازٹ محفوظ کریں",
    working: "محفوظ ہو رہا ہے…",
    saved: "محفوظ ہو گیا۔",
    errors: {
      count: "گنا ہوا کیش پورے روپوں میں لکھیں",
      amount: "جمع کی گئی رقم پورے روپوں میں لکھیں",
      slip: "بینک سلپ یا ٹرانزیکشن نمبر لکھیں",
      photo: "جمع کرانے کی سلپ کی واضح تصویر لیں",
      short: "کیش کم ہے۔ جب تک پوری رقم دراز میں نہ ہو، دن بند نہیں ہوگا۔",
      more_than_held: "یہ یہاں موجود کیش سے زیادہ ہے",
      slip_used: "یہ سلپ نمبر پہلے استعمال ہو چکا ہے",
      not_staff: "آپ اس آؤٹ لیٹ پر کام نہیں کرتے",
      failed: "محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔",
    },
    shortBy: "کمی",
  },
} as const;
