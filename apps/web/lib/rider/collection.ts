/** Counter collection (T-138, FL-28, ADR 0024): parsing, results and EN/UR text. */
export interface Waiting {
  readonly id: string;
  readonly awb: string;
  readonly name: string;
  readonly codMinor: number;
  readonly hasEmail: boolean;
  readonly codeSentAt: string | null;
  readonly locked: boolean;
}

export function parseWaiting(v: unknown): Waiting[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .map((r) => ({
      id: String(r.id ?? ""),
      awb: String(r.awb ?? ""),
      name: String(r.name ?? ""),
      codMinor: Number(r.cod_minor) || 0,
      hasEmail: r.has_email === true,
      codeSentAt: typeof r.code_sent_at === "string" ? r.code_sent_at : null,
      locked: r.locked === true,
    }))
    .filter((w) => w.id && w.awb);
}

export type CollectResult =
  "ok" | "no_code" | "used" | "locked" | "expired" | "wrong_code" | "name" | "photo" | "failed";
const RESULTS: readonly CollectResult[] = [
  "ok",
  "no_code",
  "used",
  "locked",
  "expired",
  "wrong_code",
  "name",
  "photo",
];
export const parseCollect = (v: unknown): CollectResult =>
  RESULTS.includes(v as CollectResult) ? (v as CollectResult) : "failed";

export const COLLECT_TEXT = {
  en: {
    title: "Counter collection",
    back: "Back to hub",
    none: "No parcels waiting for collection here.",
    cod: (rs: string) => `Collect ${rs} cash`,
    prepaid: "Nothing to collect",
    sendCode: "Send collection code",
    resend: "Send a new code",
    sent: "Code sent to the buyer's email and buyer link",
    noEmail: "Buyer has no email: the code shows only on their buyer link",
    code: "Collection code from the buyer",
    receiver: "Receiver's name",
    photo: "Photo of the handover",
    hand: "Hand over",
    done: (awb: string) => `${awb} collected`,
    lockedNote: "Too many wrong codes: send a new code",
    results: {
      no_code: "Send the collection code first",
      used: "Already collected",
      locked: "Too many wrong codes: send a new code",
      expired: "Code expired: send a new code",
      wrong_code: "Wrong code",
      name: "Write the receiver's name",
      photo: "Take a photo of the handover",
      failed: "Could not save. Try again.",
    } as Partial<Record<CollectResult, string>>,
  },
  ur: {
    title: "کاؤنٹر سے وصولی",
    back: "ہب پر واپس",
    none: "یہاں وصولی کے لیے کوئی پارسل منتظر نہیں۔",
    cod: (rs: string) => `${rs} نقد وصول کریں`,
    prepaid: "کوئی رقم وصول نہیں کرنی",
    sendCode: "وصولی کوڈ بھیجیں",
    resend: "نیا کوڈ بھیجیں",
    sent: "کوڈ خریدار کی ای میل اور لنک پر بھیج دیا گیا",
    noEmail: "خریدار کی ای میل نہیں: کوڈ صرف ان کے لنک پر نظر آئے گا",
    code: "خریدار سے وصولی کوڈ",
    receiver: "وصول کنندہ کا نام",
    photo: "حوالگی کی تصویر",
    hand: "حوالے کریں",
    done: (awb: string) => `${awb} وصول ہو گیا`,
    lockedNote: "بہت زیادہ غلط کوڈ: نیا کوڈ بھیجیں",
    results: {
      no_code: "پہلے وصولی کوڈ بھیجیں",
      used: "پہلے ہی وصول ہو چکا",
      locked: "بہت زیادہ غلط کوڈ: نیا کوڈ بھیجیں",
      expired: "کوڈ کی مدت ختم: نیا کوڈ بھیجیں",
      wrong_code: "کوڈ غلط ہے",
      name: "وصول کنندہ کا نام لکھیں",
      photo: "حوالگی کی تصویر لیں",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Partial<Record<CollectResult, string>>,
  },
} as const;
