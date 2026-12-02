import type { BuyerStage, CancelReason, LinkError } from "./buyer-link";

interface Text {
  readonly title: string;
  readonly from: (shop: string) => string;
  readonly deliverTo: string;
  readonly pay: string;
  readonly nothing: string;
  readonly stage: Record<BuyerStage, string>;
  readonly confirmTitle: string;
  readonly confirmHint: string;
  readonly pinBtn: string;
  readonly pinOk: (m: number) => string;
  readonly pinWeak: (m: number) => string;
  readonly pinDenied: string;
  readonly landmark: string;
  readonly landmarkPh: string;
  readonly confirm: string;
  readonly update: string;
  readonly done: string;
  readonly saved: string;
  readonly savedPin: string;
  readonly cancelTitle: string;
  readonly cancelHint: string;
  readonly reasons: Record<CancelReason, string>;
  readonly cancelBtn: string;
  readonly cancelSure: string;
  readonly cancelYes: string;
  readonly cancelNo: string;
  readonly cancelled: string;
  readonly errors: Record<LinkError, string>;
  readonly track: string;
  readonly privacy: string;
  readonly lang: string;
}

export const BUYER_TEXT: Record<"en" | "ur", Text> = {
  en: {
    title: "Your parcel",
    from: (shop) => `From ${shop}`,
    deliverTo: "Deliver to",
    pay: "Pay on delivery",
    nothing: "Nothing to pay on delivery",
    stage: {
      booked: "Booked, waiting for pickup",
      on_the_way: "On the way to you",
      delivered: "Delivered",
      cancelled: "Cancelled",
      closed: "Closed",
    },
    confirmTitle: "Confirm your order",
    confirmHint:
      "Confirm that you ordered this. Adding your location and a landmark helps the rider find you the first time.",
    pinBtn: "Use my current location",
    pinOk: (m) => `Location found (within ${m} m).`,
    pinWeak: (m) =>
      `Location is not exact enough (${m} m). Go outside or turn on GPS and try again.`,
    pinDenied: "We could not read your location. You can still confirm and add a landmark.",
    landmark: "Landmark (optional)",
    landmarkPh: "e.g. near the green mosque, gate 2",
    confirm: "Confirm order",
    update: "Save changes",
    done: "You confirmed this order.",
    saved: "Saved. Thank you.",
    savedPin: "Your location is saved for the rider.",
    cancelTitle: "Did not order this?",
    cancelHint: "You can cancel until the parcel is picked up. The seller will be told.",
    reasons: {
      not_ordered: "I did not order this",
      changed_mind: "I changed my mind",
      wrong_details: "Wrong item or details",
      other: "Other reason",
    },
    cancelBtn: "Cancel this order",
    cancelSure: "Cancel this order? This cannot be undone.",
    cancelYes: "Yes, cancel",
    cancelNo: "Keep the order",
    cancelled: "This order is cancelled. The seller has been told.",
    errors: {
      invalid: "This link is not valid. Please open the link from your email again.",
      expired: "This link has expired. Track your parcel with its tracking number instead.",
      too_late: "This can no longer be changed because the parcel has moved on.",
      pin: "The location could not be read. Please try again.",
      pin_accuracy: "Location is not exact enough. Please try again outside.",
      landmark: "Landmark should be 2 to 200 characters.",
      other: "Something went wrong. Please try again in a minute.",
    },
    track: "Track this parcel",
    privacy: "This page is private to you. Do not share the link.",
    lang: "اردو",
  },
  ur: {
    title: "آپ کا پارسل",
    from: (shop) => `${shop} کی طرف سے`,
    deliverTo: "ڈیلیوری کا پتہ",
    pay: "ڈیلیوری پر ادائیگی",
    nothing: "ڈیلیوری پر کچھ ادا نہیں کرنا",
    stage: {
      booked: "بک ہو گیا، پک اپ کا انتظار ہے",
      on_the_way: "آپ کی طرف روانہ ہے",
      delivered: "پہنچا دیا گیا",
      cancelled: "کینسل",
      closed: "بند",
    },
    confirmTitle: "اپنا آرڈر کنفرم کریں",
    confirmHint:
      "تصدیق کریں کہ یہ آرڈر آپ نے دیا ہے۔ اپنی جگہ اور کوئی نشانی بتانے سے رائیڈر پہلی بار میں آپ تک پہنچ جاتا ہے۔",
    pinBtn: "میری موجودہ جگہ لیں",
    pinOk: (m) => `جگہ مل گئی (${m} میٹر کے اندر)۔`,
    pinWeak: (m) => `جگہ درست نہیں (${m} میٹر)۔ باہر جا کر یا GPS آن کر کے دوبارہ کوشش کریں۔`,
    pinDenied: "آپ کی جگہ نہیں مل سکی۔ آپ پھر بھی کنفرم کر کے نشانی لکھ سکتے ہیں۔",
    landmark: "نشانی (اختیاری)",
    landmarkPh: "مثلاً سبز مسجد کے پاس، گیٹ نمبر 2",
    confirm: "آرڈر کنفرم کریں",
    update: "تبدیلی محفوظ کریں",
    done: "آپ یہ آرڈر کنفرم کر چکے ہیں۔",
    saved: "محفوظ ہو گیا۔ شکریہ۔",
    savedPin: "آپ کی جگہ رائیڈر کے لیے محفوظ ہے۔",
    cancelTitle: "یہ آرڈر آپ نے نہیں دیا؟",
    cancelHint: "پارسل اٹھائے جانے تک آپ آرڈر کینسل کر سکتے ہیں۔ سیلر کو اطلاع دے دی جائے گی۔",
    reasons: {
      not_ordered: "میں نے یہ آرڈر نہیں دیا",
      changed_mind: "میرا ارادہ بدل گیا",
      wrong_details: "غلط چیز یا تفصیل",
      other: "کوئی اور وجہ",
    },
    cancelBtn: "یہ آرڈر کینسل کریں",
    cancelSure: "آرڈر کینسل کریں؟ یہ واپس نہیں ہو سکتا۔",
    cancelYes: "ہاں، کینسل کریں",
    cancelNo: "آرڈر رہنے دیں",
    cancelled: "یہ آرڈر کینسل ہو گیا ہے۔ سیلر کو اطلاع دے دی گئی ہے۔",
    errors: {
      invalid: "یہ لنک درست نہیں۔ براہ کرم ای میل والا لنک دوبارہ کھولیں۔",
      expired: "اس لنک کی مدت ختم ہو گئی ہے۔ ٹریکنگ نمبر سے پارسل ٹریک کریں۔",
      too_late: "اب یہ تبدیل نہیں ہو سکتا کیونکہ پارسل آگے جا چکا ہے۔",
      pin: "جگہ نہیں پڑھی جا سکی۔ دوبارہ کوشش کریں۔",
      pin_accuracy: "جگہ درست نہیں۔ باہر جا کر دوبارہ کوشش کریں۔",
      landmark: "نشانی 2 سے 200 حروف کی ہونی چاہیے۔",
      other: "کچھ غلط ہو گیا۔ ایک منٹ بعد دوبارہ کوشش کریں۔",
    },
    track: "یہ پارسل ٹریک کریں",
    privacy: "یہ صفحہ صرف آپ کے لیے ہے۔ لنک کسی کو نہ بھیجیں۔",
    lang: "English",
  },
};
