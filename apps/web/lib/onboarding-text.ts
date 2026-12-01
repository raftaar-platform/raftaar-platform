/** Seller sign-up and KYC screen (T-052), Urdu and English. Urdu proofread. */
export type Lang = "en" | "ur";

export const ONBOARDING_TEXT = {
  en: {
    title: "Open your seller account",
    lead: "Four short steps. Our team checks your details, usually within 24 hours. You can book pickups as soon as you are approved.",
    switchTo: "اردو",
    status: {
      draft: "Not submitted yet",
      submitted: "Submitted: our team is reviewing your details",
      changes_requested: "Changes needed: please see the note below and submit again",
      approved: "Approved: you can book pickups",
      rejected: "Not approved",
    },
    note: "Note from our team",
    step: "Step",
    done: "Done",
    profile: {
      title: "Shop details",
      name: "Shop or business name",
      city: "Pickup city",
      chooseCity: "Choose a city",
      address: "Pickup address",
      phone: "Shop mobile number",
      save: "Save shop details",
    },
    cnic: {
      title: "Owner's CNIC",
      number: "CNIC number",
      hint: "13 digits, like 35202-1234567-1. We keep only the last 4 digits.",
      front: "Photo of the CNIC front",
      back: "Photo of the CNIC back",
      fileHint:
        "A photo of the card itself (JPG or PNG, up to 5 MB): all four corners visible, text clear, no other papers.",
      save: "Save CNIC",
      upload: "Upload",
      uploaded: "Uploaded",
    },
    payout: {
      title: "Where we pay your COD",
      method: "Payment method",
      methods: {
        raast: "Raast (bank IBAN)",
        bank_transfer: "Bank transfer (IBAN)",
        jazzcash: "JazzCash",
        easypaisa: "Easypaisa",
      },
      accountTitle: "Account title",
      bank: "Bank name (for bank and Raast)",
      number: "IBAN or wallet number",
      numberHint: "IBAN starts with PK and has 24 characters. Wallet: 03001234567.",
      save: "Save payout account",
      saved: "Saved account ending",
    },
    submit: {
      title: "Send for review",
      body: "Check your details, then send them to our team. You cannot change them while they are being reviewed.",
      button: "Submit for review",
    },
    toDashboard: "Go to my dashboard",
    ref: {
      label: "Your application number",
      body: "Quote this number when you call or WhatsApp us about your account.",
      ask: "Ask about my application",
    },
    errors: {
      profile: "Please check the shop details.",
      cnic: "Enter the 13-digit CNIC number.",
      duplicate: "This CNIC is already registered with another account. Our team will contact you.",
      file: "Upload a JPG or PNG photo up to 5 MB.",
      cnic_photo:
        "This does not look like a CNIC photo. Photograph only the card, flat and in good light, with all four corners showing.",
      payout: "Please check the payout account details.",
      incomplete: "Some steps are not finished yet.",
      locked: "Your details are being reviewed and cannot be changed now.",
      failed: "Something went wrong. Please try again.",
    },
    saved: "Saved.",
    submitted: "Sent for review. We will email you.",
  },
  ur: {
    title: "اپنا سیلر اکاؤنٹ کھولیں",
    lead: "چار مختصر مراحل۔ ہماری ٹیم عموماً 24 گھنٹوں میں آپ کی تفصیل چیک کرتی ہے۔ منظوری ملتے ہی آپ پک اپ بک کر سکیں گے۔",
    switchTo: "English",
    status: {
      draft: "ابھی جمع نہیں کرایا گیا",
      submitted: "جمع ہو گیا: ہماری ٹیم آپ کی تفصیل کا جائزہ لے رہی ہے",
      changes_requested: "تبدیلی درکار ہے: نیچے دیا گیا نوٹ دیکھیں اور دوبارہ جمع کرائیں",
      approved: "منظور: آپ پک اپ بک کر سکتے ہیں",
      rejected: "منظور نہیں ہوا",
    },
    note: "ہماری ٹیم کا نوٹ",
    step: "مرحلہ",
    done: "مکمل",
    profile: {
      title: "دکان کی تفصیل",
      name: "دکان یا کاروبار کا نام",
      city: "پک اپ کا شہر",
      chooseCity: "شہر منتخب کریں",
      address: "پک اپ کا پتا",
      phone: "دکان کا موبائل نمبر",
      save: "دکان کی تفصیل محفوظ کریں",
    },
    cnic: {
      title: "مالک کا شناختی کارڈ",
      number: "شناختی کارڈ نمبر",
      hint: "13 ہندسے، جیسے 35202-1234567-1۔ ہم صرف آخری 4 ہندسے رکھتے ہیں۔",
      front: "شناختی کارڈ کے سامنے والے رخ کی تصویر",
      back: "شناختی کارڈ کے پچھلے رخ کی تصویر",
      fileHint:
        "صرف شناختی کارڈ کی تصویر (JPG یا PNG، زیادہ سے زیادہ 5 MB): چاروں کونے نظر آئیں، تحریر صاف ہو، ساتھ کوئی اور کاغذ نہ ہو۔",
      save: "شناختی کارڈ محفوظ کریں",
      upload: "اپلوڈ کریں",
      uploaded: "اپلوڈ ہو گیا",
    },
    payout: {
      title: "آپ کی COD رقم کہاں بھیجیں",
      method: "ادائیگی کا طریقہ",
      methods: {
        raast: "راست (بینک IBAN)",
        bank_transfer: "بینک ٹرانسفر (IBAN)",
        jazzcash: "جاز کیش",
        easypaisa: "ایزی پیسہ",
      },
      accountTitle: "اکاؤنٹ ٹائٹل",
      bank: "بینک کا نام (بینک اور راست کے لیے)",
      number: "IBAN یا والٹ نمبر",
      numberHint: "IBAN کا آغاز PK سے ہوتا ہے اور اس میں 24 حروف ہوتے ہیں۔ والٹ: 03001234567۔",
      save: "ادائیگی کا اکاؤنٹ محفوظ کریں",
      saved: "محفوظ اکاؤنٹ، آخری ہندسے",
    },
    submit: {
      title: "جائزے کے لیے بھیجیں",
      body: "اپنی تفصیل ایک بار دیکھ لیں، پھر ہماری ٹیم کو بھیج دیں۔ جائزے کے دوران آپ تفصیل تبدیل نہیں کر سکیں گے۔",
      button: "جائزے کے لیے جمع کرائیں",
    },
    toDashboard: "میرے ڈیش بورڈ پر جائیں",
    ref: {
      label: "آپ کا درخواست نمبر",
      body: "اپنے اکاؤنٹ کے بارے میں کال یا واٹس ایپ کرتے وقت یہ نمبر بتائیں۔",
      ask: "اپنی درخواست کے بارے میں پوچھیں",
    },
    errors: {
      profile: "براہِ کرم دکان کی تفصیل چیک کریں۔",
      cnic: "13 ہندسوں کا شناختی کارڈ نمبر لکھیں۔",
      duplicate:
        "یہ شناختی کارڈ پہلے سے کسی اور اکاؤنٹ پر رجسٹرڈ ہے۔ ہماری ٹیم آپ سے رابطہ کرے گی۔",
      file: "JPG یا PNG تصویر اپلوڈ کریں، زیادہ سے زیادہ 5 MB۔",
      cnic_photo:
        "یہ شناختی کارڈ کی تصویر نہیں لگتی۔ صرف کارڈ کی تصویر لیں، سیدھی رکھ کر اور اچھی روشنی میں، چاروں کونے نظر آئیں۔",
      payout: "براہِ کرم ادائیگی کے اکاؤنٹ کی تفصیل چیک کریں۔",
      incomplete: "کچھ مراحل ابھی مکمل نہیں ہوئے۔",
      locked: "آپ کی تفصیل کا جائزہ جاری ہے، ابھی تبدیلی نہیں ہو سکتی۔",
      failed: "کچھ گڑبڑ ہو گئی۔ دوبارہ کوشش کریں۔",
    },
    saved: "محفوظ ہو گیا۔",
    submitted: "جائزے کے لیے بھیج دیا گیا۔ ہم آپ کو ای میل کریں گے۔",
  },
} as const;

export type OnboardingError = keyof (typeof ONBOARDING_TEXT)["en"]["errors"];
export const isOnboardingError = (v: unknown): v is OnboardingError =>
  typeof v === "string" && Object.hasOwn(ONBOARDING_TEXT.en.errors, v);
