/**
 * Content for the public /rates, /cities, /faq and /about pages (T-165 part 2). Text only.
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

export type LaunchStatus = "live" | "next" | "planned";

export interface PlaceText {
  readonly en: string;
  readonly ur: string;
}

export interface CityLaunch {
  readonly city: PlaceText;
  readonly status: LaunchStatus;
  readonly when: PlaceText;
  /** Pickup and drop-off points (founder list, 23 Dec 2026). */
  readonly points?: readonly PlaceText[];
}

const LIVE_NOTE: PlaceText = {
  en: "Live: pickup and drop-off points",
  ur: "لائیو: پک اپ اور ڈراپ آف پوائنٹس",
};

export const LAUNCHES: readonly CityLaunch[] = [
  {
    city: { en: "Islamabad", ur: "اسلام آباد" },
    status: "live",
    when: {
      en: "Live: city hub open, plus pickup and drop-off points",
      ur: "لائیو: شہری ہب کھلا ہے، ساتھ پک اپ اور ڈراپ آف پوائنٹس",
    },
    points: [{ en: "Bhara Kahu", ur: "بھارہ کہو" }],
  },
  {
    city: { en: "Rawalpindi", ur: "راولپنڈی" },
    status: "live",
    when: LIVE_NOTE,
    points: [
      { en: "Commercial Market, Sixth Road", ur: "کمرشل مارکیٹ، سکستھ روڈ" },
      { en: "Gulzar-e-Quaid", ur: "گلزارِ قائد" },
    ],
  },
  {
    city: { en: "Wah Cantt", ur: "واہ کینٹ" },
    status: "live",
    when: LIVE_NOTE,
    points: [
      { en: "Aslam Market", ur: "اسلم مارکیٹ" },
      { en: "New City Phase II", ur: "نیو سٹی فیز 2" },
    ],
  },
  {
    city: { en: "Hasan Abdal", ur: "حسن ابدال" },
    status: "live",
    when: LIVE_NOTE,
    points: [{ en: "Hasan Abdal city", ur: "حسن ابدال شہر" }],
  },
  {
    city: { en: "Peshawar", ur: "پشاور" },
    status: "live",
    when: LIVE_NOTE,
    points: [{ en: "Near the main bus terminal (adda)", ur: "مین بس اڈا کے قریب" }],
  },
  {
    city: { en: "Karak", ur: "کرک" },
    status: "live",
    when: LIVE_NOTE,
    points: [{ en: "Opposite the main bus terminal", ur: "مین بس ٹرمینل کے بالمقابل" }],
  },
  {
    city: { en: "Multan", ur: "ملتان" },
    status: "live",
    when: LIVE_NOTE,
    points: [
      { en: "Manzoorabad", ur: "منظور آباد" },
      { en: "Near Vehari Chowk", ur: "نزد وہاڑی چوک" },
      { en: "Sher Shah", ur: "شیر شاہ" },
    ],
  },
  {
    city: { en: "Rahim Yar Khan", ur: "رحیم یار خان" },
    status: "live",
    when: LIVE_NOTE,
    points: [
      { en: "Main Bypass, near old Khanpur Adda", ur: "مین بائی پاس، نزد پرانا خانپور اڈا" },
      { en: "Shahi Road Bypass, Chak 72", ur: "شاہی روڈ بائی پاس، چک 72" },
    ],
  },
  {
    city: { en: "Khanpur", ur: "خانپور" },
    status: "live",
    when: LIVE_NOTE,
    points: [
      {
        en: "Rahim Yar Khan–Khanpur Road, opposite the Elementary School and ground",
        ur: "رحیم یار خان خانپور روڈ، ایلیمنٹری اسکول اور گراؤنڈ کے بالمقابل",
      },
      { en: "Jetha Phatti", ur: "جیٹھہ پھٹی" },
      { en: "Sehja", ur: "سہجہ" },
    ],
  },
  {
    city: { en: "Liaquatpur", ur: "لیاقت پور" },
    status: "live",
    when: LIVE_NOTE,
    points: [
      { en: "Main Liaquatpur Chowk", ur: "مین لیاقت پور چوک" },
      { en: "Kalma Chowk", ur: "کلمہ چوک" },
    ],
  },
  {
    city: { en: "Sadiqabad", ur: "صادق آباد" },
    status: "live",
    when: LIVE_NOTE,
    points: [{ en: "Aslam Town", ur: "اسلم ٹاؤن" }],
  },
  {
    city: { en: "Taxila", ur: "ٹیکسلا" },
    status: "live",
    when: LIVE_NOTE,
    points: [{ en: "New City Phase II, F Block", ur: "نیو سٹی فیز 2، ایف بلاک" }],
  },
];

export const LIVE_CITIES = LAUNCHES.filter((c) => c.status === "live").map((c) => c.city.en);

/** URL name of a city: "Rahim Yar Khan" -> "rahim-yar-khan" (T-537 city pages). */
export const citySlug = (en: string): string =>
  en
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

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
      en: "Islamabad, Rawalpindi, Wah Cantt, Hasan Abdal, Peshawar, Karak, Multan, Rahim Yar Khan, Khanpur and Liaquatpur, with pickup and drop-off points in each; Sadiqabad from mid-February 2027. See raftaarexpress.pk/cities.",
      ur: "اسلام آباد، راولپنڈی، واہ کینٹ، حسن ابدال، پشاور، کرک، ملتان، رحیم یار خان، خانپور اور لیاقت پور، ہر شہر میں پک اپ اور ڈراپ آف پوائنٹس کے ساتھ؛ صادق آباد فروری 2027 کے وسط سے۔ raftaarexpress.pk/cities دیکھیں۔",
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
