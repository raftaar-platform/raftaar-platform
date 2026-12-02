import type { EditError, ParcelDetails } from "./edit-parcel";

interface Text {
  readonly title: (awb: string) => string;
  readonly back: string;
  readonly lockedNote: string;
  readonly editTitle: string;
  readonly editHint: string;
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly address: string;
  readonly city: string;
  readonly weight: string;
  readonly cod: string;
  readonly declared: string;
  readonly save: string;
  readonly saved: (total: string) => string;
  readonly versionsTitle: string;
  readonly versionsNone: string;
  readonly version: (n: number, at: string) => string;
  readonly restore: string;
  readonly restored: string;
  readonly differs: string;
  readonly fields: Record<keyof ParcelDetails, string>;
  readonly cancelTitle: string;
  readonly cancelHint: string;
  readonly reason: string;
  readonly cancelBtn: string;
  readonly cancelSure: string;
  readonly cancelYes: string;
  readonly cancelNo: string;
  readonly cancelled: string;
  readonly errors: Record<EditError, string>;
  readonly change: string;
}

export const EDIT_TEXT: Record<"en" | "ur", Text> = {
  en: {
    title: (awb) => `Parcel ${awb}`,
    back: "Back to parcels",
    lockedNote: "This parcel has been picked up, so its details can no longer be changed.",
    editTitle: "Change details",
    editHint:
      "You can change details until the parcel is picked up. The price is worked out again.",
    name: "Buyer name",
    phone: "Buyer mobile",
    email: "Buyer email (optional)",
    address: "Address",
    city: "City",
    weight: "Weight (kg)",
    cod: "Cash to collect (Rs)",
    declared: "Declared value (Rs)",
    save: "Save changes",
    saved: (total) => `Saved. New price: ${total}. The old details are kept below.`,
    versionsTitle: "Earlier versions",
    versionsNone: "No changes yet.",
    version: (n, at) => `Version ${n} · ${at}`,
    restore: "Restore this version",
    restored: "Restored. The details you replaced are kept as a new version.",
    differs: "Different from now",
    fields: {
      name: "name",
      phone: "mobile",
      email: "email",
      address: "address",
      city: "city",
      weightG: "weight",
      codMinor: "cash to collect",
      declaredMinor: "declared value",
      totalMinor: "price",
    },
    cancelTitle: "Cancel this parcel",
    cancelHint: "Only before pickup. There is no charge for a cancelled parcel.",
    reason: "Reason (needed)",
    cancelBtn: "Cancel parcel",
    cancelSure: "Cancel this parcel? This cannot be undone.",
    cancelYes: "Yes, cancel",
    cancelNo: "Keep it",
    cancelled: "Parcel cancelled.",
    errors: {
      stale:
        "Someone else changed this parcel just now. The page has the latest details; please check and save again.",
      locked: "This parcel has moved on and can no longer be changed.",
      cod_limit: "Cash to collect is above your account's limit per parcel.",
      phone: "Enter a mobile number like 03001234567.",
      email: "Enter a valid email or leave it empty.",
      name: "Name should be 2 to 120 characters.",
      address: "Address should be 5 to 500 characters.",
      city: "Choose a city in Pakistan.",
      weight: "Weight should be between 0.001 and 100 kg.",
      amount: "Amounts must be whole rupees.",
      reason: "Please write a short reason (at least 3 characters).",
      not_found: "Parcel or version not found.",
      failed: "Something went wrong. Please try again.",
    },
    change: "Change",
  },
  ur: {
    title: (awb) => `پارسل ${awb}`,
    back: "پارسلز پر واپس",
    lockedNote: "یہ پارسل اٹھایا جا چکا ہے، اس لیے اب اس کی تفصیل نہیں بدلی جا سکتی۔",
    editTitle: "تفصیل بدلیں",
    editHint: "پارسل اٹھائے جانے تک آپ تفصیل بدل سکتے ہیں۔ قیمت دوبارہ لگائی جاتی ہے۔",
    name: "خریدار کا نام",
    phone: "خریدار کا موبائل",
    email: "خریدار کا ای میل (اختیاری)",
    address: "پتہ",
    city: "شہر",
    weight: "وزن (کلو)",
    cod: "وصول کرنے والی رقم (روپے)",
    declared: "ظاہر کردہ مالیت (روپے)",
    save: "تبدیلی محفوظ کریں",
    saved: (total) => `محفوظ ہو گیا۔ نئی قیمت: ${total}۔ پرانی تفصیل نیچے محفوظ ہے۔`,
    versionsTitle: "پچھلے ورژن",
    versionsNone: "ابھی کوئی تبدیلی نہیں ہوئی۔",
    version: (n, at) => `ورژن ${n} · ${at}`,
    restore: "یہ ورژن واپس لائیں",
    restored: "واپس آ گیا۔ جو تفصیل ہٹائی گئی وہ نئے ورژن کے طور پر محفوظ ہے۔",
    differs: "موجودہ سے مختلف",
    fields: {
      name: "نام",
      phone: "موبائل",
      email: "ای میل",
      address: "پتہ",
      city: "شہر",
      weightG: "وزن",
      codMinor: "وصول رقم",
      declaredMinor: "ظاہر کردہ مالیت",
      totalMinor: "قیمت",
    },
    cancelTitle: "یہ پارسل کینسل کریں",
    cancelHint: "صرف پک اپ سے پہلے۔ کینسل پارسل پر کوئی چارج نہیں۔",
    reason: "وجہ (ضروری)",
    cancelBtn: "پارسل کینسل کریں",
    cancelSure: "پارسل کینسل کریں؟ یہ واپس نہیں ہو سکتا۔",
    cancelYes: "ہاں، کینسل کریں",
    cancelNo: "رہنے دیں",
    cancelled: "پارسل کینسل ہو گیا۔",
    errors: {
      stale: "ابھی کسی اور نے یہ پارسل بدلا ہے۔ صفحے پر تازہ تفصیل ہے، دیکھ کر دوبارہ محفوظ کریں۔",
      locked: "یہ پارسل آگے جا چکا ہے، اب اسے بدلا نہیں جا سکتا۔",
      cod_limit: "وصول کرنے والی رقم آپ کے اکاؤنٹ کی فی پارسل حد سے زیادہ ہے۔",
      phone: "موبائل نمبر 03001234567 کی طرح لکھیں۔",
      email: "درست ای میل لکھیں یا خالی چھوڑ دیں۔",
      name: "نام 2 سے 120 حروف کا ہو۔",
      address: "پتہ 5 سے 500 حروف کا ہو۔",
      city: "پاکستان کا کوئی شہر چنیں۔",
      weight: "وزن 0.001 سے 100 کلو کے درمیان ہو۔",
      amount: "رقم پورے روپوں میں لکھیں۔",
      reason: "مختصر وجہ لکھیں (کم از کم 3 حروف)۔",
      not_found: "پارسل یا ورژن نہیں ملا۔",
      failed: "کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔",
    },
    change: "بدلیں",
  },
};
