/** Text for the staff two-step login screen (T-051). */
export const STAFF_2FA_TEXT = {
  en: {
    title: "Two-step sign-in",
    leadSetup:
      "Admin and finance accounts need a second step. Scan this code with an authenticator app (Google Authenticator or Microsoft Authenticator), then type the 6-digit code it shows.",
    leadVerify: "Open your authenticator app and type the 6-digit code for Raftaar Express.",
    manual: "Can't scan? Enter this key in the app:",
    code: "6-digit code",
    verify: "Verify",
    switchTo: "اردو",
    lost: "Lost your phone? Contact the founder to reset your second step.",
    errors: {
      code: "Enter the 6 digits from your app.",
      wrong: "That code did not match. Wait for a new code and try again.",
      busy: "Too many tries. Wait a minute, then try again.",
      failed: "Two-step sign-in could not start. Refresh the page.",
    },
  },
  ur: {
    title: "دو مرحلوں والا لاگ اِن",
    leadSetup:
      "ایڈمن اور فنانس اکاؤنٹ کے لیے دوسرا مرحلہ ضروری ہے۔ یہ کوڈ کسی Authenticator ایپ (Google Authenticator یا Microsoft Authenticator) سے اسکین کریں، پھر ایپ میں نظر آنے والا 6 ہندسوں کا کوڈ لکھیں۔",
    leadVerify: "اپنی Authenticator ایپ کھولیں اور Raftaar Express کا 6 ہندسوں کا کوڈ لکھیں۔",
    manual: "اسکین نہیں ہو رہا؟ ایپ میں یہ کی لکھ دیں:",
    code: "6 ہندسوں کا کوڈ",
    verify: "تصدیق کریں",
    switchTo: "English",
    lost: "فون گم ہو گیا؟ دوسرا مرحلہ ری سیٹ کروانے کے لیے فاؤنڈر سے رابطہ کریں۔",
    errors: {
      code: "ایپ والے 6 ہندسے لکھیں۔",
      wrong: "کوڈ درست نہیں۔ نئے کوڈ کا انتظار کریں اور دوبارہ کوشش کریں۔",
      busy: "بہت زیادہ کوششیں ہو گئیں۔ ایک منٹ بعد دوبارہ کوشش کریں۔",
      failed: "دوسرا مرحلہ شروع نہیں ہو سکا۔ صفحہ ری فریش کریں۔",
    },
  },
} as const;

export type Staff2faError = keyof (typeof STAFF_2FA_TEXT)["en"]["errors"];
export const isStaff2faError = (v: string): v is Staff2faError =>
  Object.hasOwn(STAFF_2FA_TEXT.en.errors, v);
