/** Text for COD and payouts (T-109), English and Urdu. */
import type { CodPayout, CodStage } from "./cod-summary";

interface Text {
  readonly title: string;
  readonly lead: string;
  readonly owed: string;
  readonly owedNote: string;
  readonly ready: string;
  readonly readyNote: string;
  readonly inPayout: string;
  readonly paid: string;
  readonly paused: string;
  readonly settings: string;
  readonly how: string;
  readonly rules: readonly string[];
  readonly parcels: string;
  readonly payouts: string;
  readonly cols: {
    readonly awb: string;
    readonly cod: string;
    readonly net: string;
    readonly date: string;
    readonly stage: string;
  };
  readonly pcols: {
    readonly date: string;
    readonly amount: string;
    readonly parcels: string;
    readonly status: string;
    readonly txn: string;
  };
  readonly stage: Readonly<Record<CodStage, string>>;
  readonly status: Readonly<Record<CodPayout["status"], string>>;
  readonly returned: string;
  readonly none: string;
  readonly nonePayouts: string;
}

export const COD_TEXT: Readonly<Record<"en" | "ur", Text>> = {
  en: {
    title: "COD and payouts",
    lead: "Every rupee your buyers paid, the charges taken, and when it reaches your account.",
    owed: "We owe you",
    owedNote: "COD collected minus all charges and tax",
    ready: "Ready for next payout",
    readyNote: "Cash already deposited at the hub",
    inPayout: "In a payout now",
    paid: "Paid to you so far",
    paused: "Payouts are paused until our team approves your payout account.",
    settings: "Payout account settings",
    how: "How payouts work",
    rules: [
      "A COD parcel is paid once the rider has deposited its cash at the hub.",
      "Payouts are made in batches and are due within 24 hours (48 at most).",
      "One finance person approves a payout and another sends it, with a bank transaction ID.",
      "Amounts below Rs 500 wait for the next batch. A parcel with an open complaint waits until it is resolved.",
    ],
    parcels: "Delivered and returned parcels",
    payouts: "Payouts",
    cols: { awb: "Tracking number", cod: "COD", net: "You get", date: "Delivered", stage: "Money" },
    pcols: {
      date: "Made",
      amount: "Amount",
      parcels: "Parcels",
      status: "Status",
      txn: "Bank transaction ID",
    },
    stage: {
      waiting_cash: "Rider depositing cash",
      disputed: "On hold (complaint)",
      ready: "Ready",
      in_payout: "In payout",
      paid: "Paid",
    },
    status: { DRAFT: "Being prepared", APPROVED: "Approved", PAID: "Paid", CANCELLED: "Cancelled" },
    returned: "Returned",
    none: "No delivered parcels yet.",
    nonePayouts: "No payouts yet.",
  },
  ur: {
    title: "COD اور ادائیگیاں",
    lead: "خریداروں کا ادا کیا ہوا ہر روپیہ، کٹوتیاں، اور یہ رقم آپ کے اکاؤنٹ میں کب پہنچتی ہے۔",
    owed: "ہم پر آپ کی رقم",
    owedNote: "وصول شدہ COD میں سے تمام چارجز اور ٹیکس منہا",
    ready: "اگلی ادائیگی کے لیے تیار",
    readyNote: "کیش ہب پر جمع ہو چکا",
    inPayout: "ادائیگی میں شامل",
    paid: "اب تک ادا شدہ",
    paused: "ادائیگی کے اکاؤنٹ کی منظوری تک ادائیگیاں رکی ہوئی ہیں۔",
    settings: "ادائیگی اکاؤنٹ کی سیٹنگز",
    how: "ادائیگی کیسے ہوتی ہے",
    rules: [
      "COD پارسل کی رقم تب ادا ہوتی ہے جب رائیڈر اس کا کیش ہب پر جمع کرا دے۔",
      "ادائیگیاں بیچ میں بنتی ہیں اور 24 گھنٹے کے اندر (زیادہ سے زیادہ 48) واجب ہوتی ہیں۔",
      "فنانس کا ایک فرد منظور کرتا ہے اور دوسرا بینک ٹرانزیکشن نمبر کے ساتھ بھیجتا ہے۔",
      "500 روپے سے کم رقم اگلے بیچ تک رکتی ہے۔ جس پارسل پر شکایت کھلی ہو، وہ حل ہونے تک رکتا ہے۔",
    ],
    parcels: "پہنچائے اور واپس آئے پارسل",
    payouts: "ادائیگیاں",
    cols: { awb: "ٹریکنگ نمبر", cod: "COD", net: "آپ کو ملے گا", date: "ڈیلیوری", stage: "رقم" },
    pcols: {
      date: "تاریخ",
      amount: "رقم",
      parcels: "پارسل",
      status: "صورتحال",
      txn: "بینک ٹرانزیکشن نمبر",
    },
    stage: {
      waiting_cash: "رائیڈر کیش جمع کرا رہا ہے",
      disputed: "رکی ہوئی (شکایت)",
      ready: "تیار",
      in_payout: "ادائیگی میں",
      paid: "ادا ہو گئی",
    },
    status: { DRAFT: "تیار ہو رہی ہے", APPROVED: "منظور", PAID: "ادا شدہ", CANCELLED: "منسوخ" },
    returned: "واپس",
    none: "ابھی کوئی پارسل نہیں پہنچا۔",
    nonePayouts: "ابھی کوئی ادائیگی نہیں۔",
  },
};
