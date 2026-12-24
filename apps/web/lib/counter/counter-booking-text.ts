import type { CounterError } from "./counter-booking";

interface Text {
  readonly title: string;
  readonly hint: string;
  readonly sender: string;
  readonly senderName: string;
  readonly senderPhone: string;
  readonly receiver: string;
  readonly name: string;
  readonly phone: string;
  readonly savedBuyer: string;
  readonly email: string;
  readonly address: string;
  readonly city: string;
  readonly choose: string;
  readonly weight: string;
  readonly fromScale: string;
  readonly declared: string;
  readonly payment: string;
  readonly cash: string;
  readonly wallet: string;
  readonly provider: string;
  readonly ref: string;
  readonly refHint: string;
  readonly price: string;
  readonly delivery: string;
  readonly tax: string;
  readonly total: string;
  readonly noCod: string;
  readonly submit: string;
  readonly saving: string;
  readonly errors: Record<CounterError, string>;
  readonly receipt: string;
  readonly receiptNo: string;
  readonly paidBy: string;
  readonly printReceipt: string;
  readonly printLabel: string;
  readonly newBooking: string;
  readonly takenBy: string;
  readonly thanks: string;
}

export const COUNTER_BOOKING_TEXT: Record<"en" | "ur", Text> = {
  en: {
    title: "Walk-in booking",
    hint: "For customers without a seller account. Payment is taken now; no cash on delivery.",
    sender: "Sender (customer at the counter)",
    senderName: "Sender name",
    senderPhone: "Sender mobile",
    receiver: "Receiver",
    name: "Receiver name",
    phone: "Receiver mobile",
    savedBuyer:
      "Filled from the last parcel to this number at this counter. Check with the customer.",
    email: "Receiver email (optional, for updates)",
    address: "Delivery address",
    city: "City",
    choose: "Choose a city",
    weight: "Weight (kg)",
    fromScale: "Weight filled from the scale",
    declared: "Declared value (Rs, optional)",
    payment: "Payment",
    cash: "Cash",
    wallet: "JazzCash / Easypaisa",
    provider: "Wallet",
    ref: "Transaction ID",
    refHint: "Check the payment has arrived in the company wallet before booking.",
    price: "Price",
    delivery: "Delivery",
    tax: "Tax",
    total: "To collect now",
    noCod: "Walk-in parcels are prepaid. Cash on delivery is only for seller accounts.",
    submit: "Take payment and book",
    saving: "Booking…",
    errors: {
      sender: "Enter the sender's name and a mobile like 03001234567.",
      receiver: "Enter the receiver's name (and a valid email if given).",
      phone: "Enter the receiver's mobile like 03001234567.",
      address: "Enter the full delivery address (5 to 500 characters).",
      city: "Choose the receiver's city.",
      weight: "Weight should be between 0.001 and 100 kg.",
      amount: "Declared value must be whole rupees.",
      wallet: "Choose the wallet and enter its transaction ID (6–40 letters or digits).",
      wallet_used: "This transaction ID was already used for another booking.",
      not_staff: "You are not staff at this outlet.",
      no_rates: "Prices are not active yet. Ask an admin to activate the rate card.",
      failed: "Could not book. Nothing was charged. Please try again.",
    },
    receipt: "Payment receipt",
    receiptNo: "Receipt",
    paidBy: "Paid by",
    printReceipt: "Print receipt",
    printLabel: "Print label",
    newBooking: "New booking",
    takenBy: "Received by",
    thanks: "Thank you for choosing Raftaar Express. Track your parcel at raftaarexpress.pk/track",
  },
  ur: {
    title: "واک اِن بکنگ",
    hint: "ان گاہکوں کے لیے جن کا سیلر اکاؤنٹ نہیں۔ ادائیگی ابھی لی جاتی ہے؛ کیش آن ڈیلیوری نہیں۔",
    sender: "بھیجنے والا (کاؤنٹر پر موجود گاہک)",
    senderName: "بھیجنے والے کا نام",
    senderPhone: "بھیجنے والے کا موبائل",
    receiver: "وصول کرنے والا",
    name: "وصول کرنے والے کا نام",
    phone: "وصول کرنے والے کا موبائل",
    savedBuyer: "اس کاؤنٹر سے اس نمبر پر پچھلے پارسل سے بھرا گیا۔ گاہک سے تصدیق کر لیں۔",
    email: "وصول کرنے والے کا ای میل (اختیاری، اطلاعات کے لیے)",
    address: "ڈیلیوری کا پتہ",
    city: "شہر",
    choose: "شہر چنیں",
    weight: "وزن (کلو)",
    fromScale: "وزن ترازو سے بھرا گیا",
    declared: "ظاہر کردہ مالیت (روپے، اختیاری)",
    payment: "ادائیگی",
    cash: "نقد",
    wallet: "JazzCash / Easypaisa",
    provider: "والٹ",
    ref: "ٹرانزیکشن ID",
    refHint: "بکنگ سے پہلے چیک کریں کہ رقم کمپنی والٹ میں آ گئی ہے۔",
    price: "قیمت",
    delivery: "ڈیلیوری",
    tax: "ٹیکس",
    total: "ابھی وصول کریں",
    noCod: "واک اِن پارسل پیشگی ادائیگی والے ہیں۔ کیش آن ڈیلیوری صرف سیلر اکاؤنٹس کے لیے ہے۔",
    submit: "ادائیگی لیں اور بک کریں",
    saving: "بک ہو رہا ہے…",
    errors: {
      sender: "بھیجنے والے کا نام اور موبائل (03001234567 کی طرح) لکھیں۔",
      receiver: "وصول کرنے والے کا نام لکھیں (ای میل دیں تو درست ہو)۔",
      phone: "وصول کرنے والے کا موبائل 03001234567 کی طرح لکھیں۔",
      address: "پورا ڈیلیوری پتہ لکھیں (5 سے 500 حروف)۔",
      city: "وصول کرنے والے کا شہر چنیں۔",
      weight: "وزن 0.001 سے 100 کلو کے درمیان ہو۔",
      amount: "مالیت پورے روپوں میں لکھیں۔",
      wallet: "والٹ چنیں اور اس کی ٹرانزیکشن ID لکھیں (6 سے 40 حروف یا ہندسے)۔",
      wallet_used: "یہ ٹرانزیکشن ID پہلے کسی اور بکنگ میں استعمال ہو چکی ہے۔",
      not_staff: "آپ اس آؤٹ لیٹ کے اسٹاف نہیں ہیں۔",
      no_rates: "قیمتیں ابھی فعال نہیں۔ ایڈمن سے ریٹ کارڈ فعال کروائیں۔",
      failed: "بکنگ نہیں ہو سکی۔ کوئی رقم درج نہیں ہوئی۔ دوبارہ کوشش کریں۔",
    },
    receipt: "ادائیگی کی رسید",
    receiptNo: "رسید",
    paidBy: "ادائیگی",
    printReceipt: "رسید پرنٹ کریں",
    printLabel: "لیبل پرنٹ کریں",
    newBooking: "نئی بکنگ",
    takenBy: "وصول کنندہ",
    thanks: "رفتار ایکسپریس کا شکریہ۔ اپنا پارسل raftaarexpress.pk/track پر ٹریک کریں",
  },
};
