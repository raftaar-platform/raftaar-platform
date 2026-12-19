/** Seller menu (T-094): one entry per item in SELLER_TEXT.nav, same order. */
export const SELLER_SECTIONS = [
  "",
  "book",
  "local",
  "parcels",
  "payouts",
  "complaints",
  "settings",
] as const;
export type SellerSection = (typeof SELLER_SECTIONS)[number];

export const isSellerSection = (v: string): v is Exclude<SellerSection, ""> =>
  v !== "" && (SELLER_SECTIONS as readonly string[]).includes(v);

export const sectionHref = (s: SellerSection, lang: "en" | "ur"): string =>
  `/seller${s ? `/${s}` : ""}?lang=${lang}`;

/** What each section will do, shown until it is built. Honest: no promise of a date. */
export const SECTION_TEXT = {
  en: {
    book: {
      title: "Book a pickup",
      body: "Online booking opens as soon as the Pakistan rate card is switched on. Until then, call or WhatsApp your hub and we book it for you.",
    },
    local: {
      title: "Rider now",
      body: "A rider comes to your shop and takes the parcel straight to your buyer in the same city.",
    },
    parcels: {
      title: "Parcels",
      body: "Every parcel you send, with search by tracking number, buyer or city, and live status.",
    },
    payouts: {
      title: "COD and payouts",
      body: "Cash collected for you, fees and tax per parcel, and each payout with its bank slip and transaction ID.",
    },
    complaints: {
      title: "Complaints",
      body: "Raise a complaint on any parcel, attach photos, and follow it until it is resolved.",
    },
    settings: {
      title: "Settings",
      body: "Shop details, pickup address, bank account for payouts, and staff who can use this account.",
    },
    soon: "Being built now",
    back: "Back to overview",
  },
  ur: {
    book: {
      title: "پک اپ بک کریں",
      body: "پاکستان ریٹ کارڈ آن ہوتے ہی آن لائن بکنگ کھل جائے گی۔ تب تک اپنے ہب کو کال یا واٹس ایپ کریں، ہم آپ کی بکنگ کر دیں گے۔",
    },
    local: {
      title: "ابھی رائیڈر",
      body: "رائیڈر آپ کی دکان سے پارسل لے کر اسی شہر میں سیدھا خریدار تک پہنچاتا ہے۔",
    },
    parcels: {
      title: "پارسل",
      body: "آپ کا ہر پارسل، ٹریکنگ نمبر، خریدار یا شہر سے تلاش، اور تازہ صورتحال کے ساتھ۔",
    },
    payouts: {
      title: "COD اور ادائیگیاں",
      body: "آپ کے لیے وصول شدہ رقم، ہر پارسل کی فیس اور ٹیکس، اور ہر ادائیگی بینک سلپ اور ٹرانزیکشن ID کے ساتھ۔",
    },
    complaints: {
      title: "شکایات",
      body: "کسی بھی پارسل پر شکایت درج کریں، تصاویر لگائیں، اور فیصلے تک اس کی صورتحال دیکھیں۔",
    },
    settings: {
      title: "سیٹنگز",
      body: "دکان کی تفصیل، پک اپ کا پتا، ادائیگی کا بینک اکاؤنٹ، اور وہ اسٹاف جو یہ اکاؤنٹ استعمال کر سکے۔",
    },
    soon: "اس پر کام جاری ہے",
    back: "جائزے پر واپس جائیں",
  },
} as const;
