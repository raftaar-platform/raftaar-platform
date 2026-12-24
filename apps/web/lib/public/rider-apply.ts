/** Rider application (T-126). Pure helpers and wording; the database checks everything again. */

export const VEHICLES = [
  "motorcycle",
  "bicycle",
  "on_foot",
  "car",
  "van",
  "public_transport",
] as const;
export type Vehicle = (typeof VEHICLES)[number];
export const isVehicle = (v: unknown): v is Vehicle => VEHICLES.includes(v as Vehicle);

export const DOC_KINDS = [
  "cnic_front",
  "cnic_back",
  "selfie",
  "driving_licence",
  "vehicle_registration",
] as const;
export type RiderDocKind = (typeof DOC_KINDS)[number];
export const isDocKind = (v: unknown): v is RiderDocKind => DOC_KINDS.includes(v as RiderDocKind);
/** Documents with an expiry date the rider must type (same rule as the database). */
export const needsExpiry = (k: RiderDocKind): boolean =>
  k === "cnic_front" || k === "driving_licence";

export type ApplyError =
  | "name"
  | "phone"
  | "phone_in_use"
  | "city"
  | "vehicle"
  | "area"
  | "file"
  | "expiry"
  | "signin"
  | "failed";

export function applyErrorFrom(message: string | null | undefined): ApplyError {
  const m = message ?? "";
  if (m.includes("SIGN_IN_REQUIRED") || m.includes("RIDERS_ONLY")) return "signin";
  if (m.includes("NAME_REQUIRED")) return "name";
  if (m.includes("PHONE_IN_USE")) return "phone_in_use";
  if (m.includes("PHONE_REQUIRED")) return "phone";
  if (m.includes("BAD_VEHICLE")) return "vehicle";
  if (m.includes("AREA_NOT_SERVED")) return "area";
  if (m.includes("EXPIRY_REQUIRED")) return "expiry";
  return "failed";
}

/** JPEG, PNG or PDF by their first bytes; anything else is refused. */
export function sniffDoc(b: Uint8Array): "image/jpeg" | "image/png" | "application/pdf" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return "image/png";
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46)
    return "application/pdf";
  return null;
}

export interface ApplicationDoc {
  readonly kind: RiderDocKind;
  readonly status: "PENDING" | "VERIFIED" | "REJECTED" | "EXPIRED" | null;
  readonly reason: string | null;
}
export interface RiderApplication {
  readonly vehicle: string;
  readonly active: boolean;
  readonly city: string;
  readonly documents: readonly ApplicationDoc[];
}

export function parseApplication(data: unknown): RiderApplication | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const docs = Array.isArray(o.documents) ? o.documents : [];
  return {
    vehicle: String(o.vehicle ?? ""),
    active: o.active === true,
    city: String(o.city ?? ""),
    documents: docs.flatMap((d) => {
      const x = (d ?? {}) as Record<string, unknown>;
      if (!isDocKind(x.kind)) return [];
      const s = x.status;
      return [
        {
          kind: x.kind,
          status:
            s === "PENDING" || s === "VERIFIED" || s === "REJECTED" || s === "EXPIRED" ? s : null,
          reason: typeof x.reason === "string" ? x.reason : null,
        },
      ];
    }),
  };
}

/** A document still needs an upload when it was never sent, was rejected or has expired. */
export const needsUpload = (d: ApplicationDoc): boolean =>
  d.status === null || d.status === "REJECTED" || d.status === "EXPIRED";

export const APPLY_TEXT = {
  en: {
    title: "Apply to ride",
    step1: "Confirm your email",
    step1Hint: "We send a 6-digit code. No password.",
    name: "Full name (as on CNIC)",
    email: "Email",
    sendCode: "Send code",
    phone: "Mobile (03xx…)",
    city: "City where you will ride",
    vehicle: "How will you ride?",
    vehicles: {
      motorcycle: "Motorbike",
      bicycle: "Cycle",
      on_foot: "On foot",
      car: "Car",
      van: "Van",
      public_transport: "Bus / public transport",
    },
    apply: "Apply",
    working: "Saving…",
    progress: "Your application",
    docs: {
      cnic_front: "CNIC front",
      cnic_back: "CNIC back",
      selfie: "Selfie (your face, clear)",
      driving_licence: "Driving licence",
      vehicle_registration: "Vehicle registration book / card",
    },
    status: {
      none: "Not uploaded",
      PENDING: "Sent, waiting for check",
      VERIFIED: "Verified",
      REJECTED: "Rejected",
      EXPIRED: "Expired",
    },
    upload: "Upload",
    photo: "Take or choose a photo",
    expiry: "Expiry date",
    allSent: "All documents sent. We check them within 2 working days and call you.",
    active: "You are verified. Open the rider app.",
    openApp: "Open rider app",
    terms: "Pay and terms",
    errors: {
      name: "Write your full name.",
      phone: "Enter a mobile number like 03001234567.",
      phone_in_use: "This mobile number is already used by another account. Call 0317 6468573.",
      city: "Choose your city.",
      vehicle: "Choose how you will ride.",
      area: "We are not in this city yet.",
      file: "Upload a clear JPG, PNG or PDF under 5 MB.",
      expiry: "Enter a future expiry date.",
      signin: "Please confirm your email again.",
      failed: "Could not save. Please try again.",
    } as Record<ApplyError, string>,
  },
  ur: {
    title: "رائیڈر بننے کی درخواست",
    step1: "اپنی ای میل کی تصدیق کریں",
    step1Hint: "ہم 6 ہندسوں کا کوڈ بھیجیں گے۔ پاسورڈ نہیں۔",
    name: "پورا نام (شناختی کارڈ کے مطابق)",
    email: "ای میل",
    sendCode: "کوڈ بھیجیں",
    phone: "موبائل (03xx…)",
    city: "کس شہر میں رائیڈ کریں گے",
    vehicle: "آپ کی سواری",
    vehicles: {
      motorcycle: "موٹر سائیکل",
      bicycle: "سائیکل",
      on_foot: "پیدل",
      car: "گاڑی",
      van: "وین",
      public_transport: "بس / پبلک ٹرانسپورٹ",
    },
    apply: "درخواست دیں",
    working: "محفوظ ہو رہا ہے…",
    progress: "آپ کی درخواست",
    docs: {
      cnic_front: "شناختی کارڈ (سامنے)",
      cnic_back: "شناختی کارڈ (پیچھے)",
      selfie: "سیلفی (چہرہ واضح)",
      driving_licence: "ڈرائیونگ لائسنس",
      vehicle_registration: "گاڑی کی رجسٹریشن بک / کارڈ",
    },
    status: {
      none: "اپلوڈ نہیں ہوا",
      PENDING: "بھیج دیا، جانچ باقی",
      VERIFIED: "تصدیق شدہ",
      REJECTED: "مسترد",
      EXPIRED: "میعاد ختم",
    },
    upload: "اپلوڈ کریں",
    photo: "تصویر لیں یا منتخب کریں",
    expiry: "میعاد ختم ہونے کی تاریخ",
    allSent: "تمام کاغذات بھیج دیے گئے۔ ہم 2 کام کے دنوں میں جانچ کر کے آپ کو کال کریں گے۔",
    active: "آپ کی تصدیق ہو گئی ہے۔ رائیڈر ایپ کھولیں۔",
    openApp: "رائیڈر ایپ کھولیں",
    terms: "کمائی اور شرائط",
    errors: {
      name: "اپنا پورا نام لکھیں۔",
      phone: "موبائل نمبر لکھیں، جیسے 03001234567۔",
      phone_in_use: "یہ نمبر کسی اور اکاؤنٹ پر ہے۔ 0317 6468573 پر کال کریں۔",
      city: "اپنا شہر چنیں۔",
      vehicle: "اپنی سواری چنیں۔",
      area: "ہم ابھی اس شہر میں نہیں ہیں۔",
      file: "واضح JPG، PNG یا PDF اپلوڈ کریں، 5 MB سے کم۔",
      expiry: "آنے والی تاریخ لکھیں۔",
      signin: "براہِ کرم اپنی ای میل دوبارہ تصدیق کریں۔",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں۔",
    } as Record<ApplyError, string>,
  },
} as const;
