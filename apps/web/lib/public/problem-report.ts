/** T-548: buyer reports a problem from /track (no account). Text in English and Urdu. */

export const PROBLEM_REASONS = [
  "LATE",
  "DAMAGED",
  "WRONG_ITEM",
  "RIDER_BEHAVIOUR",
  "COD_AMOUNT",
  "OTHER",
] as const;
export type ProblemReason = (typeof PROBLEM_REASONS)[number];

export const PROBLEM_ERRORS = [
  "BAD_REASON",
  "NOTE_TOO_LONG",
  "NOT_MATCHED",
  "RATE_LIMITED",
  "WINDOW_CLOSED",
  "PHONE",
  "UNAVAILABLE",
] as const;
export type ProblemError = (typeof PROBLEM_ERRORS)[number];

export const isProblemReason = (v: string): v is ProblemReason =>
  (PROBLEM_REASONS as readonly string[]).includes(v);
export const isProblemError = (v: string): v is ProblemError =>
  (PROBLEM_ERRORS as readonly string[]).includes(v);

/** A Pakistani mobile in any common form (0300…, 92300…, +92 300…); the database checks it again. */
export function looksLikePkMobile(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  return /^03\d{9}$/.test(d) || /^923\d{9}$/.test(d) || /^3\d{9}$/.test(d);
}

export const PROBLEM_TEXT = {
  en: {
    open: "Problem with this parcel?",
    lead: "Tell us what went wrong. Our team and the seller will see it and contact you.",
    reason: "What happened?",
    reasons: {
      LATE: "It is late",
      DAMAGED: "Parcel is damaged",
      WRONG_ITEM: "Wrong item",
      RIDER_BEHAVIOUR: "Rider behaviour",
      COD_AMOUNT: "Wrong cash amount",
      OTHER: "Something else",
    },
    note: "Details (optional)",
    phone: "Your mobile number",
    phoneHint: "The number the parcel was booked for. We use it only to check it is your parcel.",
    send: "Send report",
    sent: (ref: string) => `Thank you. Your report ${ref} has reached our team and the seller.`,
    already: (ref: string) =>
      `We already have an open report for this parcel (${ref}). Our team will contact you.`,
    errors: {
      BAD_REASON: "Choose what happened.",
      NOTE_TOO_LONG: "Please keep the details under 500 characters.",
      NOT_MATCHED: "That mobile number does not match this parcel.",
      RATE_LIMITED: "Too many tries. Please try again later or contact us.",
      WINDOW_CLOSED: "Reports are taken up to 14 days after delivery. Please contact us.",
      PHONE: "Enter a mobile number like 0300 1234567.",
      UNAVAILABLE: "Could not send right now. Please try again shortly.",
    },
  },
  ur: {
    open: "اس پارسل میں کوئی مسئلہ ہے؟",
    lead: "بتائیں کیا غلط ہوا۔ ہماری ٹیم اور سیلر اسے دیکھیں گے اور آپ سے رابطہ کریں گے۔",
    reason: "کیا ہوا؟",
    reasons: {
      LATE: "دیر ہو گئی ہے",
      DAMAGED: "پارسل خراب ہے",
      WRONG_ITEM: "غلط چیز آئی",
      RIDER_BEHAVIOUR: "رائیڈر کا رویہ",
      COD_AMOUNT: "رقم غلط لی گئی",
      OTHER: "کچھ اور",
    },
    note: "تفصیل (اختیاری)",
    phone: "آپ کا موبائل نمبر",
    phoneHint: "وہی نمبر جس پر پارسل بک ہوا۔ یہ صرف یہ جانچنے کے لیے ہے کہ پارسل آپ کا ہے۔",
    send: "رپورٹ بھیجیں",
    sent: (ref: string) => `شکریہ۔ آپ کی رپورٹ ${ref} ہماری ٹیم اور سیلر تک پہنچ گئی ہے۔`,
    already: (ref: string) =>
      `اس پارسل کی ایک رپورٹ (${ref}) پہلے سے کھلی ہے۔ ہماری ٹیم آپ سے رابطہ کرے گی۔`,
    errors: {
      BAD_REASON: "بتائیں کیا ہوا۔",
      NOTE_TOO_LONG: "تفصیل 500 حروف سے کم رکھیں۔",
      NOT_MATCHED: "یہ موبائل نمبر اس پارسل سے میل نہیں کھاتا۔",
      RATE_LIMITED: "بہت زیادہ کوششیں ہو گئیں۔ بعد میں کوشش کریں یا ہم سے رابطہ کریں۔",
      WINDOW_CLOSED: "رپورٹ ڈیلیوری کے 14 دن تک لی جاتی ہے۔ ہم سے رابطہ کریں۔",
      PHONE: "موبائل نمبر اس طرح لکھیں: 0300 1234567",
      UNAVAILABLE: "ابھی نہیں بھیجا جا سکا۔ تھوڑی دیر بعد کوشش کریں۔",
    },
  },
} as const;

/** A buyer report as the seller and ops pages read it (my_parcel_problems / parcel_problem_queue). */
export interface ProblemReport {
  readonly id: string;
  readonly ref: string;
  readonly awb: string;
  readonly seller?: string;
  readonly reason: ProblemReason;
  readonly note: string | null;
  readonly status: "OPEN" | "CLOSED";
  readonly closing_note: string | null;
  readonly created_at: string;
  readonly closed_at: string | null;
}

export function parseProblemReports(data: unknown): ProblemReport[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (r): r is ProblemReport =>
      typeof r === "object" &&
      r !== null &&
      typeof (r as ProblemReport).id === "string" &&
      isProblemReason(String((r as ProblemReport).reason)),
  );
}
