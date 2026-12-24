/** Outlet and hub partner applications (T-127 / T-128). Pure helpers and wording. */

export type PartnerKind = "outlet" | "hub";
export const isPartnerKind = (v: unknown): v is PartnerKind => v === "outlet" || v === "hub";

export type PartnerError =
  "name" | "phone" | "address" | "cnic" | "city" | "space" | "signin" | "failed";

export function partnerErrorFrom(message: string | null | undefined): PartnerError {
  const m = message ?? "";
  if (m.includes("SIGN_IN_REQUIRED")) return "signin";
  if (m.includes("NAME_REQUIRED")) return "name";
  if (m.includes("PHONE_REQUIRED")) return "phone";
  if (m.includes("ADDRESS_REQUIRED")) return "address";
  if (m.includes("CNIC_REQUIRED")) return "cnic";
  if (m.includes("UNKNOWN_CITY")) return "city";
  if (m.includes("SPACE_REQUIRED")) return "space";
  return "failed";
}

/** Only the last 4 CNIC digits are kept (never the full number). */
export function cnicLast4(v: unknown): string | null {
  const d = String(v ?? "").replace(/[^0-9]/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
}

export interface PartnerApplication {
  readonly ref: string;
  readonly kind: PartnerKind;
  readonly status: "PENDING" | "APPROVED" | "REJECTED";
  readonly business: string;
  readonly city: string;
  readonly reason: string | null;
}

export function parsePartnerApps(data: unknown): PartnerApplication[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const s = o.status;
    if (typeof o.ref !== "string" || !isPartnerKind(o.kind)) return [];
    if (s !== "PENDING" && s !== "APPROVED" && s !== "REJECTED") return [];
    return [
      {
        ref: o.ref,
        kind: o.kind,
        status: s,
        business: String(o.business ?? ""),
        city: String(o.city ?? ""),
        reason: typeof o.reason === "string" ? o.reason : null,
      },
    ];
  });
}

export const PARTNER_TEXT = {
  en: {
    title: { outlet: "Apply to open an outlet", hub: "Apply to become a hub partner" },
    step1: "Confirm your email",
    step1Hint: "We send a 6-digit code. No password.",
    yourName: "Your name",
    email: "Email",
    sendCode: "Send code",
    business: { outlet: "Shop name", hub: "Business / warehouse name" },
    contact: "Owner name (as on CNIC)",
    phone: "Mobile (03xx…)",
    city: "City",
    address: { outlet: "Shop address (road, area)", hub: "Space address (plot, area)" },
    cnic: "Owner CNIC (we keep only the last 4 digits)",
    area: "Covered space (square feet)",
    staff: "Staff you can provide",
    note: "Anything else? (optional)",
    submit: "Send application",
    working: "Sending…",
    yours: "Your applications",
    status: {
      PENDING: "Received, we will call you",
      APPROVED: "Approved: sign in to start",
      REJECTED: "Not approved",
    },
    approvedOutlet: "Open the counter",
    approvedHub: "Open the hub desk",
    again: "You can apply again with the changes.",
    terms: "Earnings and terms",
    errors: {
      name: "Write the business name and the owner name.",
      phone: "Enter a mobile number like 03001234567.",
      address: "Write the full address (at least 10 letters).",
      cnic: "Enter the owner's CNIC number.",
      city: "Choose a city.",
      space: "Enter the covered space and the number of staff.",
      signin: "Please confirm your email again.",
      failed: "Could not send. Please try again.",
    } as Record<PartnerError, string>,
  },
  ur: {
    title: { outlet: "آؤٹ لیٹ کھولنے کی درخواست", hub: "ہب پارٹنر بننے کی درخواست" },
    step1: "اپنی ای میل کی تصدیق کریں",
    step1Hint: "ہم 6 ہندسوں کا کوڈ بھیجیں گے۔ پاسورڈ نہیں۔",
    yourName: "آپ کا نام",
    email: "ای میل",
    sendCode: "کوڈ بھیجیں",
    business: { outlet: "دکان کا نام", hub: "کاروبار / گودام کا نام" },
    contact: "مالک کا نام (شناختی کارڈ کے مطابق)",
    phone: "موبائل (03xx…)",
    city: "شہر",
    address: { outlet: "دکان کا پتا (سڑک، علاقہ)", hub: "جگہ کا پتا (پلاٹ، علاقہ)" },
    cnic: "مالک کا شناختی کارڈ نمبر (ہم صرف آخری 4 ہندسے رکھتے ہیں)",
    area: "چھت والی جگہ (مربع فٹ)",
    staff: "آپ کتنا عملہ دے سکتے ہیں",
    note: "کچھ اور؟ (اختیاری)",
    submit: "درخواست بھیجیں",
    working: "بھیجی جا رہی ہے…",
    yours: "آپ کی درخواستیں",
    status: {
      PENDING: "موصول ہو گئی، ہم آپ کو کال کریں گے",
      APPROVED: "منظور: سائن اِن کر کے کام شروع کریں",
      REJECTED: "منظور نہیں ہوئی",
    },
    approvedOutlet: "کاؤنٹر کھولیں",
    approvedHub: "ہب ڈیسک کھولیں",
    again: "تبدیلی کے ساتھ دوبارہ درخواست دے سکتے ہیں۔",
    terms: "کمائی اور شرائط",
    errors: {
      name: "کاروبار کا نام اور مالک کا نام لکھیں۔",
      phone: "موبائل نمبر لکھیں، جیسے 03001234567۔",
      address: "پورا پتا لکھیں (کم از کم 10 حروف)۔",
      cnic: "مالک کا شناختی کارڈ نمبر لکھیں۔",
      city: "شہر چنیں۔",
      space: "جگہ کا رقبہ اور عملے کی تعداد لکھیں۔",
      signin: "براہِ کرم اپنی ای میل دوبارہ تصدیق کریں۔",
      failed: "درخواست نہیں جا سکی، دوبارہ کوشش کریں۔",
    } as Record<PartnerError, string>,
  },
} as const;
