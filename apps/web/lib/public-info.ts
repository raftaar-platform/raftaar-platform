/**
 * Content for the public /rates, /coverage, /faq and /about pages (T-165 part 2). Text only.
 * Booking prices come from the active pricing rule set in the database; this published card
 * must match it (founder decision 14 Dec 2026: same charges as PostEx's public calculator).
 */

export interface RateRow {
  readonly zone: { readonly en: string; readonly ur: string };
  /** All-in rupees (fuel surcharge and 16% GST included) for 0.5 kg, 1 kg, 2 kg. */
  readonly rs: readonly [number, number, number];
}

/**
 * Rate card v2 (docs/pricing/launch-rates.md): PostEx's public calculator, October 2026, all
 * charges included. Our system has two zones, so "other cities" uses PostEx's other-province price.
 */
export const RATE_CARD: readonly RateRow[] = [
  { zone: { en: "Same city", ur: "اسی شہر میں" }, rs: [157, 172, 345] },
  { zone: { en: "Other cities", ur: "دوسرے شہروں میں" }, rs: [274, 305, 611] },
];

/** Cash-on-delivery fee as published (rate card v2 keeps v1's COD rule). */
export const COD_FEE = { percent: 1, minRs: 50 } as const;

export const RATE_WEIGHTS = ["0.5 kg", "1 kg", "2 kg"] as const;

export type LaunchStatus = "soon" | "next" | "planned";

export interface CityLaunch {
  readonly city: { readonly en: string; readonly ur: string };
  readonly status: LaunchStatus;
  readonly when: { readonly en: string; readonly ur: string };
}

export const LAUNCHES: readonly CityLaunch[] = [
  {
    city: { en: "Islamabad", ur: "اسلام آباد" },
    status: "soon",
    when: { en: "Hub opens by end of January 2027", ur: "ہب جنوری 2027 کے آخر تک" },
  },
  {
    city: { en: "Rawalpindi", ur: "راولپنڈی" },
    status: "soon",
    when: { en: "Served from the Islamabad hub", ur: "اسلام آباد ہب سے سروس" },
  },
  {
    city: { en: "Sadiqabad", ur: "صادق آباد" },
    status: "next",
    when: { en: "Mid-February 2027", ur: "فروری 2027 کا وسط" },
  },
  ...(
    [
      ["Wah Cantt", "واہ کینٹ"],
      ["Taxila", "ٹیکسلا"],
      ["Peshawar", "پشاور"],
      ["Multan", "ملتان"],
      ["Rahim Yar Khan", "رحیم یار خان"],
    ] as const
  ).map(([en, ur]) => ({
    city: { en, ur },
    status: "planned" as const,
    when: { en: "Riders and outlets joining now", ur: "رائیڈرز اور آؤٹ لیٹس شامل ہو رہے ہیں" },
  })),
];

export interface Faq {
  readonly q: { readonly en: string; readonly ur: string };
  readonly a: { readonly en: string; readonly ur: string };
}

export const FAQS: readonly Faq[] = [
  {
    q: { en: "How do I track my parcel?", ur: "میں اپنا پارسل کیسے ٹریک کروں؟" },
    a: {
      en: "Enter the tracking number (it starts with REPK) on raftaarexpress.pk/track. You see every step from pickup to delivery.",
      ur: "ٹریکنگ نمبر (جو REPK سے شروع ہوتا ہے) raftaarexpress.pk/track پر لکھیں۔ پک اپ سے ڈیلیوری تک ہر قدم نظر آئے گا۔",
    },
  },
  {
    q: { en: "What is the delivery code?", ur: "ڈیلیوری کوڈ کیا ہے؟" },
    a: {
      en: "The buyer gets a one-time code. The rider hands over the parcel only when the buyer tells the code, so nobody else can receive it.",
      ur: "خریدار کو ایک وقتی کوڈ ملتا ہے۔ رائیڈر پارسل صرف کوڈ بتانے پر دیتا ہے، اس لیے کوئی اور وصول نہیں کر سکتا۔",
    },
  },
  {
    q: { en: "How much does delivery cost?", ur: "ڈیلیوری کتنے کی ہے؟" },
    a: {
      en: "Same city from Rs 157 for 0.5 kg, all charges included. See the full card on raftaarexpress.pk/rates; the exact price is shown before you book.",
      ur: "اسی شہر میں 0.5 کلو کے لیے Rs 157 سے، تمام چارجز شامل۔ مکمل ریٹ raftaarexpress.pk/rates پر دیکھیں؛ بکنگ سے پہلے حتمی قیمت دکھائی جاتی ہے۔",
    },
  },
  {
    q: { en: "How do sellers get their COD money?", ur: "سیلرز کو COD کی رقم کیسے ملتی ہے؟" },
    a: {
      en: "Cash collected at the door is recorded in the rider app on the spot and paid out to the seller's bank account, with a bank slip for every payout.",
      ur: "دروازے پر لی گئی رقم اسی وقت رائیڈر ایپ میں درج ہوتی ہے اور سیلر کے بینک اکاؤنٹ میں ادا ہوتی ہے، ہر ادائیگی کی بینک سلپ کے ساتھ۔",
    },
  },
  {
    q: {
      en: "Can I send a parcel without an account?",
      ur: "کیا اکاؤنٹ کے بغیر پارسل بھیج سکتا ہوں؟",
    },
    a: {
      en: "Yes. Book a home pickup on raftaarexpress.pk/send and pay the rider at pickup.",
      ur: "جی ہاں۔ raftaarexpress.pk/send پر گھر سے پک اپ بک کریں اور رائیڈر کو پک اپ پر ادائیگی کریں۔",
    },
  },
  {
    q: { en: "Which cities do you serve?", ur: "آپ کن شہروں میں ہیں؟" },
    a: {
      en: "Islamabad and Rawalpindi first (hub by end of January 2027), then Sadiqabad in mid-February 2027. See raftaarexpress.pk/coverage.",
      ur: "پہلے اسلام آباد اور راولپنڈی (ہب جنوری 2027 کے آخر تک)، پھر فروری 2027 کے وسط میں صادق آباد۔ raftaarexpress.pk/coverage دیکھیں۔",
    },
  },
  {
    q: { en: "How do I become a rider or open an outlet?", ur: "رائیڈر یا آؤٹ لیٹ کیسے بنوں؟" },
    a: {
      en: "Apply on raftaarexpress.pk/join/rider or raftaarexpress.pk/join/outlet. Riders are verified before their first delivery.",
      ur: "raftaarexpress.pk/join/rider یا raftaarexpress.pk/join/outlet پر اپلائی کریں۔ رائیڈرز کی پہلی ڈیلیوری سے پہلے تصدیق ہوتی ہے۔",
    },
  },
];
