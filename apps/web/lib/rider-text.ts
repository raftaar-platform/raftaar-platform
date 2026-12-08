/** Rider app text (T-112). Urdu first; riders can switch to English. */
import type { DeliverError, FailReason } from "./rider";

interface Text {
  readonly title: string;
  readonly lead: (n: number) => string;
  readonly empty: string;
  readonly call: string;
  readonly map: string;
  readonly collect: string;
  readonly noCash: string;
  readonly attempt: (n: number) => string;
  readonly deliver: string;
  readonly cannot: string;
  readonly photo: string;
  readonly photoDone: string;
  readonly gps: string;
  readonly gpsDone: (m: number) => string;
  readonly gpsWeak: (m: number) => string;
  readonly verify: string;
  readonly sendCode: string;
  readonly codeSent: (to: string) => string;
  readonly code: string;
  readonly noEmail: string;
  readonly hubCallAsk: string;
  readonly hubCallOk: string;
  readonly refresh: string;
  readonly confirm: string;
  readonly working: string;
  readonly delivered: (cod: string) => string;
  readonly reason: string;
  readonly reasons: Readonly<Record<FailReason, string>>;
  readonly retryOn: string;
  readonly saveFail: string;
  readonly failedSaved: string;
  readonly cancel: string;
  readonly errors: Readonly<Record<DeliverError, string>>;
}

export const RIDER_TEXT: Readonly<Record<"en" | "ur", Text>> = {
  ur: {
    title: "آج کی ڈیلیوری",
    lead: (n) => `آپ کے پاس ${n} پارسل ہیں۔`,
    empty: "ابھی کوئی پارسل نہیں۔ ہب سے پارسل لینے کے بعد یہاں نظر آئیں گے۔",
    call: "کال",
    map: "نقشہ",
    collect: "وصول کریں",
    noCash: "کوئی رقم نہیں لینی",
    attempt: (n) => `کوشش ${n} از 3`,
    deliver: "ڈیلیور ہو گیا",
    cannot: "ڈیلیور نہیں ہو سکا",
    photo: "پارسل کی تصویر لیں",
    photoDone: "تصویر تیار",
    gps: "مقام لیں",
    gpsDone: (m) => `مقام مل گیا (${m} میٹر)`,
    gpsWeak: (m) => `مقام کمزور ہے (${m} میٹر)۔ کھلی جگہ پر دوبارہ کوشش کریں۔`,
    verify: "خریدار کی تصدیق",
    sendCode: "خریدار کو کوڈ بھیجیں",
    codeSent: (to) => `کوڈ ${to} پر بھیج دیا گیا (10 منٹ کے لیے)`,
    code: "خریدار کا 6 ہندسوں کا کوڈ",
    noEmail: "اس خریدار کا ای میل نہیں۔ ہب کو کال کرنے کا کہیں۔",
    hubCallAsk: "ہب کو کہیں کہ خریدار کو کال کر کے تصدیق کرے، پھر تازہ کریں۔",
    hubCallOk: "ہب نے کال پر تصدیق کر دی۔",
    refresh: "تازہ کریں",
    confirm: "ڈیلیوری محفوظ کریں",
    working: "محفوظ ہو رہا ہے…",
    delivered: (cod) => `ڈیلیور ہو گیا۔ ${cod}`,
    reason: "وجہ",
    retryOn: "خریدار نے کس دن کہا؟",
    reasons: {
      buyer_unreachable: "خریدار فون نہیں اٹھا رہا",
      buyer_refused: "خریدار نے لینے سے انکار کیا",
      address_not_found: "پتا نہیں ملا",
      buyer_rescheduled: "خریدار نے دوسرا وقت کہا",
      cash_not_ready: "خریدار کے پاس رقم نہیں",
      other: "کچھ اور",
    },
    saveFail: "وجہ محفوظ کریں",
    failedSaved: "محفوظ ہو گیا۔ پارسل ہب پر واپس لے جائیں۔",
    cancel: "واپس",
    errors: {
      photo: "پہلے پارسل کی تصویر لیں۔",
      gps: "مقام 100 میٹر کے اندر ہونا چاہیے۔ دوبارہ مقام لیں۔",
      otp_wrong: "کوڈ غلط ہے۔ دوبارہ چیک کریں۔",
      otp_expired: "کوڈ کی مدت ختم۔ نیا کوڈ بھیجیں۔",
      otp_locked: "بہت زیادہ غلط کوشش۔ نیا کوڈ بھیجیں یا ہب کال استعمال کریں۔",
      no_email: "اس خریدار کا ای میل نہیں۔ ہب کال استعمال کریں۔",
      too_many_codes: "ایک گھنٹے میں 3 کوڈ بھیجے جا چکے۔ ہب کال استعمال کریں۔",
      hub_call: "ہب نے ابھی کال پر تصدیق نہیں کی۔",
      not_yours: "یہ پارسل اب آپ کے پاس نہیں۔ صفحہ تازہ کریں۔",
      retry_date: "خریدار کا بتایا ہوا دن چنیں (کل سے 7 دن تک)",
      failed: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    },
  },
  en: {
    title: "Today's deliveries",
    lead: (n) => `You have ${n} parcels.`,
    empty: "No parcels yet. They appear here after the hub hands them to you.",
    call: "Call",
    map: "Map",
    collect: "Collect",
    noCash: "No cash to collect",
    attempt: (n) => `Attempt ${n} of 3`,
    deliver: "Delivered",
    cannot: "Could not deliver",
    photo: "Take a photo of the parcel",
    photoDone: "Photo ready",
    gps: "Get location",
    gpsDone: (m) => `Location found (${m} m)`,
    gpsWeak: (m) => `Location is weak (${m} m). Try again in the open.`,
    verify: "Confirm the buyer",
    sendCode: "Send code to buyer",
    codeSent: (to) => `Code sent to ${to} (valid 10 minutes)`,
    code: "Buyer's 6-digit code",
    noEmail: "This buyer has no email. Ask the hub to call them.",
    hubCallAsk: "Ask the hub to call the buyer to confirm, then refresh.",
    hubCallOk: "The hub confirmed by phone.",
    refresh: "Refresh",
    confirm: "Save delivery",
    working: "Saving…",
    delivered: (cod) => `Delivered. ${cod}`,
    reason: "Reason",
    retryOn: "Which day did the buyer ask for?",
    reasons: {
      buyer_unreachable: "Buyer not answering",
      buyer_refused: "Buyer refused",
      address_not_found: "Address not found",
      buyer_rescheduled: "Buyer asked for another time",
      cash_not_ready: "Buyer has no cash",
      other: "Something else",
    },
    saveFail: "Save reason",
    failedSaved: "Saved. Take the parcel back to the hub.",
    cancel: "Back",
    errors: {
      photo: "Take a photo of the parcel first.",
      gps: "Location must be within 100 m. Get location again.",
      otp_wrong: "Wrong code. Check again.",
      otp_expired: "Code expired. Send a new one.",
      otp_locked: "Too many wrong tries. Send a new code or use the hub call.",
      no_email: "This buyer has no email. Use the hub call.",
      too_many_codes: "3 codes sent this hour. Use the hub call.",
      hub_call: "The hub has not confirmed by phone yet.",
      not_yours: "This parcel is no longer with you. Refresh the page.",
      retry_date: "Choose the day the buyer asked for (tomorrow to 7 days)",
      failed: "Could not save. Please try again.",
    },
  },
};
