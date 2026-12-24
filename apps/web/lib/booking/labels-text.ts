/** Screen text around the labels (the labels themselves stay in English for riders). */
export const LABELS_TEXT = {
  en: {
    title: (n: number) => (n === 1 ? "1 label ready" : `${n} labels ready`),
    lead: "Choose 4×6 in (100 × 150 mm) or A6 paper in the print window, scale 100%, no margins.",
    print: "Print labels",
    back: "Back to booking",
    none: "No labels found. Check the tracking numbers, or sign in with the seller account that booked them.",
  },
  ur: {
    title: (n: number) => `${n} لیبل تیار`,
    lead: "پرنٹ ونڈو میں 4×6 انچ (100 × 150 ملی میٹر) یا A6 کاغذ چنیں، اسکیل 100%، کوئی مارجن نہیں۔",
    print: "لیبل پرنٹ کریں",
    back: "بکنگ پر واپس",
    none: "کوئی لیبل نہیں ملا۔ ٹریکنگ نمبر چیک کریں، یا اسی سیلر اکاؤنٹ سے لاگ اِن کریں جس سے بکنگ ہوئی۔",
  },
} as const;
