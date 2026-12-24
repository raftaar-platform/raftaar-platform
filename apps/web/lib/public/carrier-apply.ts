/** Community carrier application (T-300 slice 1). Pure helpers and wording; the database checks again. */

export const TRAVEL_MODES = ["bus", "van", "car", "train", "motorcycle", "air"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];
export const isTravelMode = (v: unknown): v is TravelMode => TRAVEL_MODES.includes(v as TravelMode);

/** ISO weekdays: 1 = Monday ... 7 = Sunday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Form values to a sorted, de-duplicated list of ISO weekdays; empty when none are valid. */
export function travelDays(values: readonly unknown[]): number[] {
  const out = new Set<number>();
  for (const v of values) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 7) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** Last four CNIC digits only: from "35202-1234567-1" or "1" etc. Null unless exactly 4 digits typed. */
export const cnicLast4 = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return /^[0-9]{4}$/.test(s) ? s : null;
};

/** "Islamabad → Taxila" in English; "Islamabad سے Taxila تک" in Urdu (an arrow reads backwards in RTL). */
export const routeText = (lang: "en" | "ur", from: string, to: string): string =>
  lang === "ur" ? `${from} سے ${to} تک` : `${from} → ${to}`;

export type CarrierError =
  | "name"
  | "phone"
  | "phone_in_use"
  | "route"
  | "days"
  | "mode"
  | "cnic"
  | "area"
  | "signin"
  | "failed";

export function carrierErrorFrom(message: string | null | undefined): CarrierError {
  const m = message ?? "";
  if (m.includes("SIGN_IN_REQUIRED")) return "signin";
  if (m.includes("NAME_REQUIRED")) return "name";
  if (m.includes("PHONE_IN_USE")) return "phone_in_use";
  if (m.includes("PHONE_REQUIRED")) return "phone";
  if (m.includes("ROUTE_REQUIRED")) return "route";
  if (m.includes("DAYS_REQUIRED")) return "days";
  if (m.includes("BAD_MODE")) return "mode";
  if (m.includes("CNIC_REQUIRED")) return "cnic";
  if (m.includes("AREA_NOT_SERVED")) return "area";
  return "failed";
}

export interface CarrierApplication {
  readonly status: "PENDING" | "APPROVED" | "REJECTED";
  readonly reason: string | null;
  readonly fromCity: string;
  readonly toCity: string;
  readonly days: readonly number[];
  readonly mode: string;
}

export function parseCarrierApplication(data: unknown): CarrierApplication | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const status = o.status;
  if (status !== "PENDING" && status !== "APPROVED" && status !== "REJECTED") return null;
  return {
    status,
    reason: typeof o.reason === "string" ? o.reason : null,
    fromCity: String(o.from_city ?? ""),
    toCity: String(o.to_city ?? ""),
    days: Array.isArray(o.days) ? travelDays(o.days) : [],
    mode: String(o.mode ?? ""),
  };
}

export const CARRIER_TEXT = {
  en: {
    title: "Carry parcels on your trip",
    intro:
      "Travel between cities anyway? Carry sealed Raftaar parcels on your usual route and earn per parcel. You hand them over at our hubs; you never open them or collect cash.",
    step1: "Confirm your email",
    step1Hint: "We send a 6-digit code. No password.",
    name: "Full name (as on CNIC)",
    email: "Email",
    sendCode: "Send code",
    phone: "Mobile (03xx…)",
    from: "You travel from",
    to: "To",
    days: "Days you usually travel",
    dayNames: { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat", 7: "Sun" } as Record<
      number,
      string
    >,
    mode: "How do you travel?",
    modes: {
      bus: "Bus",
      van: "Van / Hiace",
      car: "Own car",
      train: "Train",
      motorcycle: "Motorbike",
      air: "Air",
    } as Record<TravelMode, string>,
    cnic: "Last 4 digits of your CNIC",
    cnicHint: "Only the last 4 digits now. We check your CNIC in person at the hub.",
    apply: "Apply",
    working: "Saving…",
    yours: "Your application",
    pending: "Received. We check it within 2 working days and call you.",
    approved: "Approved. Our hub team will call you before your next trip.",
    rejected: "Not approved",
    again: "Fix and apply again",
    terms: "Ways to earn",
    errors: {
      name: "Write your full name.",
      phone: "Enter a mobile number like 03001234567.",
      phone_in_use: "This mobile number is already used by another account. Call 0317 6468573.",
      route: "Choose two different cities.",
      days: "Tick at least one day.",
      mode: "Choose how you travel.",
      cnic: "Enter the last 4 digits of your CNIC.",
      area: "We do not have a hub in your starting city yet.",
      signin: "Please confirm your email again.",
      failed: "Could not save. Please try again.",
    } as Record<CarrierError, string>,
  },
  ur: {
    title: "اپنے سفر میں پارسل لے جائیں",
    intro:
      "شہروں کے درمیان ویسے بھی سفر کرتے ہیں؟ اپنے معمول کے راستے پر رفتار کے سیل بند پارسل لے جائیں اور ہر پارسل پر کمائیں۔ پارسل ہمارے ہب پر دیے اور لیے جاتے ہیں؛ آپ انہیں کبھی نہیں کھولتے اور نہ نقد رقم لیتے ہیں۔",
    step1: "اپنی ای میل کی تصدیق کریں",
    step1Hint: "ہم 6 ہندسوں کا کوڈ بھیجیں گے۔ پاسورڈ نہیں۔",
    name: "پورا نام (شناختی کارڈ کے مطابق)",
    email: "ای میل",
    sendCode: "کوڈ بھیجیں",
    phone: "موبائل نمبر (03xx…)",
    from: "آپ کہاں سے سفر کرتے ہیں",
    to: "کہاں تک",
    days: "عام طور پر کن دنوں سفر کرتے ہیں",
    dayNames: {
      1: "پیر",
      2: "منگل",
      3: "بدھ",
      4: "جمعرات",
      5: "جمعہ",
      6: "ہفتہ",
      7: "اتوار",
    } as Record<number, string>,
    mode: "کس ذریعے سے سفر کرتے ہیں؟",
    modes: {
      bus: "بس",
      van: "وین / ہائی ایس",
      car: "اپنی گاڑی",
      train: "ٹرین",
      motorcycle: "موٹر سائیکل",
      air: "ہوائی جہاز",
    } as Record<TravelMode, string>,
    cnic: "شناختی کارڈ کے آخری 4 ہندسے",
    cnicHint: "ابھی صرف آخری 4 ہندسے۔ شناختی کارڈ ہب پر خود آ کر دکھانا ہوگا۔",
    apply: "درخواست دیں",
    working: "محفوظ ہو رہا ہے…",
    yours: "آپ کی درخواست",
    pending: "موصول ہو گئی۔ ہم 2 کاروباری دنوں میں جانچ کر آپ کو کال کریں گے۔",
    approved: "منظور۔ آپ کے اگلے سفر سے پہلے ہماری ہب ٹیم آپ کو کال کرے گی۔",
    rejected: "منظور نہیں ہوئی",
    again: "درست کر کے دوبارہ درخواست دیں",
    terms: "کمائی کے طریقے",
    errors: {
      name: "اپنا پورا نام لکھیں۔",
      phone: "موبائل نمبر اس طرح لکھیں: 03001234567",
      phone_in_use: "یہ نمبر کسی اور اکاؤنٹ میں استعمال ہو رہا ہے۔ 0317 6468573 پر کال کریں۔",
      route: "دو مختلف شہر چنیں۔",
      days: "کم از کم ایک دن چنیں۔",
      mode: "سفر کا ذریعہ چنیں۔",
      cnic: "شناختی کارڈ کے آخری 4 ہندسے لکھیں۔",
      area: "آپ کے شہر میں ابھی ہمارا ہب نہیں ہے۔",
      signin: "براہ کرم ای میل دوبارہ تصدیق کریں۔",
      failed: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    } as Record<CarrierError, string>,
  },
} as const;
