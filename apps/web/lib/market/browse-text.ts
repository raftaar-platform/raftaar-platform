// T-561: public marketplace text, Urdu first.
export type Lang = "en" | "ur";

export const MARKET_TEXT = {
  ur: {
    title: "رفتار مارکیٹ",
    lead: "پاکستانی سیلرز کی چیزیں جو پہلے سے ہمارے ہب پر موجود ہیں۔ آرڈر سے پہلے ڈیلیوری کا دن دیکھیں، پیسے ڈیلیوری پر دیں۔",
    switchTo: "English",
    city: "آپ کا شہر",
    search: "تلاش کریں",
    searchPlaceholder: "چیز کا نام",
    go: "دکھائیں",
    all: "سب",
    sameCity: "آپ کے شہر سے",
    from: (c: string) => `${c} سے`,
    low: "تھوڑا اسٹاک",
    out: "اسٹاک ختم",
    inStock: "اسٹاک میں",
    off: (p: number) => `${p}٪ کم`,
    empty: "اس شہر کے لیے ابھی کوئی چیز نہیں۔ دوسری قسم یا شہر دیکھیں۔",
    down: "مارکیٹ ابھی دستیاب نہیں۔ تھوڑی دیر بعد کوشش کریں۔",
    soon: "آرڈر کرنے کی سہولت جلد آ رہی ہے۔ ابھی آپ چیزیں دیکھ سکتے ہیں۔",
    back: "مارکیٹ پر واپس",
    shop: "دکان",
    price: "قیمت",
    was: "پہلے",
    delivery: "ڈیلیوری",
    feeFrom: "کم از کم",
    feeTail: "(0.5 کلو، سب چارجز شامل)، ساتھ کیش آن ڈیلیوری فیس",
    expected: "متوقع ڈیلیوری",
    expectedNote: "اگر آج آرڈر کریں۔ دن آپ کے شہر اور ہب کے شہر پر منحصر ہے۔",
    returns: (d: number) => (d > 0 ? `ڈیلیوری کے ${d} دن کے اندر واپسی` : "یہ چیز واپس نہیں ہوتی"),
    notFound: "یہ چیز اب دستیاب نہیں۔",
    returnsLabel: "واپسی",
    description: "تفصیل",
    category: "قسم",
  },
  en: {
    title: "Raftaar marketplace",
    lead: "Products from Pakistani sellers, already at our hubs. See the delivery day before you order; pay cash on delivery.",
    switchTo: "اردو",
    city: "Your city",
    search: "Search",
    searchPlaceholder: "Product name",
    go: "Show",
    all: "All",
    sameCity: "From your city",
    from: (c: string) => `From ${c}`,
    low: "Few left",
    out: "Out of stock",
    inStock: "In stock",
    off: (p: number) => `${p}% off`,
    empty: "Nothing for this city yet. Try another category or city.",
    down: "The marketplace is not available right now. Please try again shortly.",
    soon: "Ordering is coming soon. You can browse products now.",
    back: "Back to the marketplace",
    shop: "Shop",
    price: "Price",
    was: "Was",
    delivery: "Delivery",
    feeFrom: "From",
    feeTail: "(0.5 kg, all charges included), plus the cash-on-delivery fee",
    expected: "Expected delivery",
    expectedNote: "If you order today. The day depends on your city and the hub's city.",
    returns: (d: number) =>
      d > 0 ? `Returns within ${d} days of delivery` : "This item cannot be returned",
    notFound: "This product is no longer available.",
    returnsLabel: "Returns",
    description: "Description",
    category: "Category",
  },
} as const;

export const langOf = (v: string | string[] | undefined): Lang =>
  (Array.isArray(v) ? v[0] : v) === "en" ? "en" : "ur";

export const one = (v: string | string[] | undefined): string =>
  (Array.isArray(v) ? (v[0] ?? "") : (v ?? "")).slice(0, 80);

/** Day like "Sat 26 Dec" in the page language. */
export const dayLabel = (iso: string, lang: Lang): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === "ur" ? "ur-PK" : "en-PK", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
