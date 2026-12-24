/** Walking courier application (T-577 slice 1). Pure helpers and wording; the database checks again. */
import { WALKER } from "@raftaar/domain";

export const RADIUS_CHOICES = WALKER.radiusChoicesM;
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Form values to a sorted, de-duplicated list of ISO weekdays; empty when none are valid. */
export function workDays(values: readonly unknown[]): number[] {
  const out = new Set<number>();
  for (const v of values) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 7) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

export const radiusFrom = (v: unknown): number | null => {
  const n = Number(v);
  return (RADIUS_CHOICES as readonly number[]).includes(n) ? n : null;
};

/** Start 0–23, end 1–24, start before end; null otherwise. */
export function hoursFrom(from: unknown, to: unknown): { from: number; to: number } | null {
  const f = Number(from);
  const t = Number(to);
  if (!Number.isInteger(f) || !Number.isInteger(t) || f < 0 || t > 24 || f >= t) return null;
  return { from: f, to: t };
}

/** Optional home pin, rounded to 3 decimals (~100 m) and only inside Pakistan's box. */
export function pinFrom(lat: unknown, lng: unknown): { lat: number; lng: number } | null | "bad" {
  const a = String(lat ?? "").trim();
  const b = String(lng ?? "").trim();
  if (!a && !b) return null;
  const la = Number(a);
  const lo = Number(b);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || la < 23 || la > 38 || lo < 60 || lo > 78)
    return "bad";
  return { lat: Math.round(la * 1000) / 1000, lng: Math.round(lo * 1000) / 1000 };
}

export const cnicLast4 = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return /^[0-9]{4}$/.test(s) ? s : null;
};

/** "1 km" / "1.5 km" / "500 m" in either language. */
export const radiusText = (lang: "en" | "ur", m: number): string =>
  m < 1000
    ? `${m} ${lang === "ur" ? "میٹر" : "m"}`
    : `${m / 1000} ${lang === "ur" ? "کلومیٹر" : "km"}`;

/** "9:00–21:00": always left to right so Urdu does not flip the range. */
export const hoursText = (from: number, to: number): string => `${from}:00–${to}:00`;

export type WalkerError =
  | "name"
  | "phone"
  | "phone_in_use"
  | "city"
  | "area"
  | "pin"
  | "radius"
  | "days"
  | "hours"
  | "cnic"
  | "not_served"
  | "signin"
  | "failed";

export function walkerErrorFrom(message: string | null | undefined): WalkerError {
  const m = message ?? "";
  if (m.includes("SIGN_IN_REQUIRED")) return "signin";
  if (m.includes("NAME_REQUIRED")) return "name";
  if (m.includes("PHONE_IN_USE")) return "phone_in_use";
  if (m.includes("PHONE_REQUIRED")) return "phone";
  if (m.includes("CITY_REQUIRED")) return "city";
  if (m.includes("AREA_REQUIRED")) return "area";
  if (m.includes("BAD_PIN")) return "pin";
  if (m.includes("BAD_RADIUS")) return "radius";
  if (m.includes("DAYS_REQUIRED")) return "days";
  if (m.includes("BAD_HOURS")) return "hours";
  if (m.includes("CNIC_REQUIRED")) return "cnic";
  if (m.includes("AREA_NOT_SERVED")) return "not_served";
  return "failed";
}

export interface WalkerApplication {
  readonly status: "PENDING" | "APPROVED" | "REJECTED";
  readonly reason: string | null;
  readonly city: string;
  readonly area: string;
  readonly radiusM: number;
  readonly days: readonly number[];
  readonly fromHour: number;
  readonly toHour: number;
}

export function parseWalkerApplication(data: unknown): WalkerApplication | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const status = o.status;
  if (status !== "PENDING" && status !== "APPROVED" && status !== "REJECTED") return null;
  return {
    status,
    reason: typeof o.reason === "string" ? o.reason : null,
    city: String(o.city ?? ""),
    area: String(o.area ?? ""),
    radiusM: Number(o.radius_m ?? 0),
    days: Array.isArray(o.days) ? workDays(o.days) : [],
    fromHour: Number(o.from_hour ?? 0),
    toHour: Number(o.to_hour ?? 0),
  };
}

export const WALKER_TEXT = {
  en: {
    title: "Deliver on foot near your home",
    intro:
      "Live near a bazaar? Carry small parcels (up to 5 kg) from local shops to buyers within walking distance of your home, in the hours you choose. No bike needed.",
    earnNote: "Earnings per delivery will be announced before the first jobs start.",
    step1: "Confirm your email",
    step1Hint: "We send a 6-digit code. No password.",
    name: "Full name (as on CNIC)",
    email: "Email",
    sendCode: "Send code",
    phone: "Mobile (03xx…)",
    city: "City",
    area: "Your area or bazaar (e.g. Aslam Town)",
    pin: "Use my location",
    pinHint: "Optional. We save it to about 100 m and only use it to find jobs near you.",
    pinSaved: "Location added",
    pinFailed: "Could not get your location. You can skip this.",
    radius: "How far will you walk from home?",
    days: "Days you can work",
    dayNames: { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat", 7: "Sun" } as Record<
      number,
      string
    >,
    from: "From",
    to: "To",
    cnic: "Last 4 digits of your CNIC",
    cnicHint: "Only the last 4 digits now. We check your CNIC in person at the hub.",
    apply: "Apply",
    working: "Saving…",
    yours: "Your application",
    pending: "Received. We check it within 2 working days and call you.",
    approved: "Approved. Our team will call you before the first jobs in your area.",
    rejected: "Not approved",
    again: "Fix and apply again",
    terms: "Ways to earn",
    errors: {
      name: "Write your full name.",
      phone: "Enter a mobile number like 03001234567.",
      phone_in_use: "This mobile number is already used by another account. Call 0317 6468573.",
      city: "Choose your city.",
      area: "Write your area or bazaar.",
      pin: "That location is not in Pakistan. Try again or skip it.",
      radius: "Choose how far you will walk.",
      days: "Tick at least one day.",
      hours: "The end time must be after the start time.",
      cnic: "Enter the last 4 digits of your CNIC.",
      not_served: "We do not have a hub or outlet in your city yet.",
      signin: "Please confirm your email again.",
      failed: "Could not save. Please try again.",
    } as Record<WalkerError, string>,
  },
  ur: {
    title: "گھر کے قریب پیدل ڈیلیوری کریں",
    intro:
      "کسی بازار کے قریب رہتے ہیں؟ مقامی دکانوں سے چھوٹے پارسل (5 کلو تک) اپنے گھر سے پیدل فاصلے پر رہنے والے خریداروں تک پہنچائیں، اپنے چنے ہوئے اوقات میں۔ موٹر سائیکل کی ضرورت نہیں۔",
    earnNote: "ہر ڈیلیوری کی کمائی پہلے کام شروع ہونے سے پہلے بتا دی جائے گی۔",
    step1: "اپنی ای میل کی تصدیق کریں",
    step1Hint: "ہم 6 ہندسوں کا کوڈ بھیجیں گے۔ پاسورڈ نہیں۔",
    name: "پورا نام (شناختی کارڈ کے مطابق)",
    email: "ای میل",
    sendCode: "کوڈ بھیجیں",
    phone: "موبائل نمبر (03xx…)",
    city: "شہر",
    area: "آپ کا علاقہ یا بازار (مثلاً اسلم ٹاؤن)",
    pin: "میری لوکیشن لگائیں",
    pinHint:
      "اختیاری۔ ہم اسے تقریباً 100 میٹر تک محفوظ کرتے ہیں اور صرف قریب کے کام ڈھونڈنے کے لیے استعمال کرتے ہیں۔",
    pinSaved: "لوکیشن لگ گئی",
    pinFailed: "لوکیشن نہیں مل سکی۔ آپ اسے چھوڑ سکتے ہیں۔",
    radius: "گھر سے کتنی دور تک پیدل جائیں گے؟",
    days: "کن دنوں کام کر سکتے ہیں",
    dayNames: {
      1: "پیر",
      2: "منگل",
      3: "بدھ",
      4: "جمعرات",
      5: "جمعہ",
      6: "ہفتہ",
      7: "اتوار",
    } as Record<number, string>,
    from: "کب سے",
    to: "کب تک",
    cnic: "شناختی کارڈ کے آخری 4 ہندسے",
    cnicHint: "ابھی صرف آخری 4 ہندسے۔ شناختی کارڈ ہب پر خود آ کر دکھانا ہوگا۔",
    apply: "درخواست دیں",
    working: "محفوظ ہو رہا ہے…",
    yours: "آپ کی درخواست",
    pending: "موصول ہو گئی۔ ہم 2 کاروباری دنوں میں جانچ کر آپ کو کال کریں گے۔",
    approved: "منظور۔ آپ کے علاقے میں پہلے کام سے پہلے ہماری ٹیم آپ کو کال کرے گی۔",
    rejected: "منظور نہیں ہوئی",
    again: "درست کر کے دوبارہ درخواست دیں",
    terms: "کمائی کے طریقے",
    errors: {
      name: "اپنا پورا نام لکھیں۔",
      phone: "موبائل نمبر اس طرح لکھیں: 03001234567",
      phone_in_use: "یہ نمبر کسی اور اکاؤنٹ میں استعمال ہو رہا ہے۔ 0317 6468573 پر کال کریں۔",
      city: "اپنا شہر چنیں۔",
      area: "اپنا علاقہ یا بازار لکھیں۔",
      pin: "یہ لوکیشن پاکستان میں نہیں۔ دوبارہ کوشش کریں یا چھوڑ دیں۔",
      radius: "چنیں کہ کتنی دور تک پیدل جائیں گے۔",
      days: "کم از کم ایک دن چنیں۔",
      hours: "ختم ہونے کا وقت شروع کے وقت کے بعد ہونا چاہیے۔",
      cnic: "شناختی کارڈ کے آخری 4 ہندسے لکھیں۔",
      not_served: "آپ کے شہر میں ابھی ہمارا ہب یا آؤٹ لیٹ نہیں ہے۔",
      signin: "براہ کرم ای میل دوبارہ تصدیق کریں۔",
      failed: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    } as Record<WalkerError, string>,
  },
} as const;
