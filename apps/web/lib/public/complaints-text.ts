/** Complaint text for sellers (T-110), English and Urdu. Admin pages are English only. */
import type { Category, ComplaintError, ComplaintStatus, Outcome } from "./complaints";

interface Text {
  readonly title: string;
  readonly lead: string;
  readonly newTitle: string;
  readonly awb: string;
  readonly awbHint: string;
  readonly category: string;
  readonly categories: Readonly<Record<Category, string>>;
  readonly description: string;
  readonly descriptionHint: string;
  readonly send: string;
  readonly holdNote: string;
  readonly list: string;
  readonly none: string;
  readonly status: Readonly<Record<ComplaintStatus, string>>;
  readonly outcomes: Readonly<Record<Outcome, string>>;
  readonly you: string;
  readonly team: string;
  readonly addNote: string;
  readonly noteSend: string;
  readonly decision: string;
  readonly ok: { readonly opened: string; readonly note: string; readonly appealed: string };
  readonly photo: string;
  readonly appeal: string;
  readonly appealHint: string;
  readonly appealSend: string;
  readonly appealStatus: Readonly<Record<string, string>>;
  readonly compensation: (rs: string) => string;
  readonly errors: Readonly<Record<ComplaintError, string>>;
}

export const COMPLAINTS_TEXT: Readonly<Record<"en" | "ur", Text>> = {
  en: {
    title: "Complaints",
    lead: "Tell us when something went wrong with a parcel. You get a reference number and every reply in one place.",
    newTitle: "New complaint",
    awb: "Tracking number",
    awbHint: "Example: REPK4829135708",
    category: "What happened?",
    categories: {
      NOT_DELIVERED: "Not delivered",
      DAMAGED: "Damaged",
      COD_SHORT: "COD amount short",
      WRONG_ITEM: "Wrong item delivered",
      LATE: "Very late",
      OTHER: "Something else",
    },
    description: "Details",
    descriptionHint: "At least 10 characters: what happened, when, and what you need.",
    send: "Send complaint",
    holdNote:
      "While a complaint is open, the payment for that parcel waits. Your other payouts are not affected.",
    list: "Your complaints",
    none: "No complaints. We hope it stays that way.",
    status: {
      OPEN: "Received",
      UNDER_REVIEW: "Being reviewed",
      RESOLVED: "Resolved",
      REJECTED: "Closed",
    },
    outcomes: {
      SELLER_COMPENSATED: "You will be compensated",
      PARTIAL: "Partly compensated",
      RAFTAAR_NOT_AT_FAULT: "No fault found on our side",
      WITHDRAWN: "Withdrawn",
    },
    you: "You",
    team: "Raftaar team",
    addNote: "Add a message",
    noteSend: "Send",
    decision: "Our decision",
    ok: {
      opened: "Complaint received. Our team will reply here.",
      note: "Message added.",
      appealed: "Appeal received. A different team member will decide.",
    },
    photo: "Photo (optional)",
    appeal: "Appeal this decision",
    appealHint:
      "One appeal, within 7 days of the decision. A different team member decides, and that decision is final.",
    appealSend: "Send appeal",
    appealStatus: {
      OPEN: "Appeal under review",
      UPHELD: "Appeal decided: decision kept",
      CHANGED: "Appeal decided: decision changed",
    },
    compensation: (rs: string) => `Compensation ${rs} is added to your next payout.`,
    errors: {
      awb: "Enter a valid tracking number.",
      category: "Choose what happened.",
      description: "Write at least 10 characters.",
      note: "Write a message first.",
      already: "This parcel already has an open complaint. Add a message to it instead.",
      not_found: "We could not find that parcel on your account.",
      closed: "This complaint is closed.",
      window: "Complaints can be opened up to 7 days after delivery or return.",
      photo: "The photo could not be added. Use a JPG or PNG under 5 MB.",
      appeal_reason: "Explain your appeal in at least 10 characters.",
      appeal_late: "The 7 days to appeal have passed.",
      appeal_done: "This complaint has already been appealed.",
      failed: "Could not save. Please try again.",
    },
  },
  ur: {
    title: "شکایات",
    lead: "کسی پارسل میں مسئلہ ہو تو ہمیں بتائیں۔ آپ کو حوالہ نمبر ملے گا اور ہر جواب ایک جگہ نظر آئے گا۔",
    newTitle: "نئی شکایت",
    awb: "ٹریکنگ نمبر",
    awbHint: "مثال: REPK4829135708",
    category: "کیا ہوا؟",
    categories: {
      NOT_DELIVERED: "پارسل نہیں پہنچا",
      DAMAGED: "پارسل خراب ہو گیا",
      COD_SHORT: "COD رقم کم ملی",
      WRONG_ITEM: "غلط چیز پہنچی",
      LATE: "بہت تاخیر ہوئی",
      OTHER: "کچھ اور",
    },
    description: "تفصیل",
    descriptionHint: "کم از کم 10 حروف: کیا ہوا، کب ہوا، اور آپ کیا چاہتے ہیں۔",
    send: "شکایت بھیجیں",
    holdNote:
      "شکایت کھلی ہونے تک اس پارسل کی ادائیگی رکی رہتی ہے۔ آپ کی باقی ادائیگیوں پر اثر نہیں پڑتا۔",
    list: "آپ کی شکایات",
    none: "کوئی شکایت نہیں۔ امید ہے ایسا ہی رہے۔",
    status: { OPEN: "موصول", UNDER_REVIEW: "جانچ جاری", RESOLVED: "حل ہو گئی", REJECTED: "بند" },
    outcomes: {
      SELLER_COMPENSATED: "آپ کو ازالہ ملے گا",
      PARTIAL: "جزوی ازالہ",
      RAFTAAR_NOT_AT_FAULT: "ہماری طرف سے غلطی نہیں ملی",
      WITHDRAWN: "واپس لے لی گئی",
    },
    you: "آپ",
    team: "رفتار ٹیم",
    addNote: "پیغام شامل کریں",
    noteSend: "بھیجیں",
    decision: "ہمارا فیصلہ",
    ok: {
      opened: "شکایت موصول ہو گئی۔ ہماری ٹیم یہیں جواب دے گی۔",
      note: "پیغام شامل ہو گیا۔",
      appealed: "اپیل موصول ہو گئی۔ ٹیم کا کوئی دوسرا رکن فیصلہ کرے گا۔",
    },
    photo: "تصویر (اختیاری)",
    appeal: "اس فیصلے کے خلاف اپیل کریں",
    appealHint:
      "فیصلے کے 7 دن کے اندر صرف ایک اپیل۔ ٹیم کا کوئی دوسرا رکن فیصلہ کرے گا، جو حتمی ہوگا۔",
    appealSend: "اپیل بھیجیں",
    appealStatus: {
      OPEN: "اپیل زیرِ غور ہے",
      UPHELD: "اپیل کا فیصلہ: پہلا فیصلہ برقرار",
      CHANGED: "اپیل کا فیصلہ: فیصلہ تبدیل",
    },
    compensation: (rs: string) => `ہرجانہ ${rs} آپ کی اگلی ادائیگی میں شامل ہے۔`,
    errors: {
      awb: "درست ٹریکنگ نمبر لکھیں۔",
      category: "چنیں کہ کیا ہوا۔",
      description: "کم از کم 10 حروف لکھیں۔",
      note: "پہلے پیغام لکھیں۔",
      already: "اس پارسل پر پہلے سے شکایت کھلی ہے۔ اسی میں پیغام شامل کریں۔",
      not_found: "یہ پارسل آپ کے اکاؤنٹ میں نہیں ملا۔",
      closed: "یہ شکایت بند ہو چکی ہے۔",
      window: "شکایت ڈیلیوری یا واپسی کے 7 دن کے اندر کھولی جا سکتی ہے۔",
      photo: "تصویر شامل نہیں ہو سکی۔ 5 MB سے چھوٹی JPG یا PNG استعمال کریں۔",
      appeal_reason: "اپیل کی وجہ کم از کم 10 حروف میں لکھیں۔",
      appeal_late: "اپیل کے 7 دن گزر چکے ہیں۔",
      appeal_done: "اس شکایت پر اپیل پہلے ہی ہو چکی ہے۔",
      failed: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    },
  },
};
