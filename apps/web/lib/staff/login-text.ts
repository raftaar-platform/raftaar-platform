export const LOGIN_TEXT = {
  en: {
    title: "Sign in to Raftaar Express",
    lead: "We'll email you a 6-digit code. No password needed.",
    email: "Email address",
    sendCode: "Send code",
    codeTitle: "Enter your code",
    codeLead: "We sent a 6-digit code to",
    code: "6-digit code",
    verify: "Sign in",
    other: "Use a different email",
    resend: "Send a new code",
    switchTo: "اردو",
    trust: "Your code works for 10 minutes. Never share it with anyone.",
    help: "Need help? WhatsApp us:",
    tabSignin: "Sign in",
    tabSignup: "New seller",
    signupTitle: "Create your seller account",
    signupLead:
      "Tell us your name and email. We'll email a 6-digit code to confirm it, then our team calls you to finish setting up your shop.",
    name: "Your full name",
    createSend: "Create account and send code",
    errors: {
      name: "Write your full name (at least 2 letters).",
      noaccount: "There is no account with this email yet. Create a seller account below.",
      email: "Enter a valid email address.",
      code: "Enter the 6-digit code from your email.",
      wrong: "That code didn't work. Check the latest email, or send a new code.",
      busy: "Too many tries. Please wait a few minutes and try again.",
      failed: "We couldn't send the code. Please try again in a minute.",
    },
  },
  ur: {
    title: "رفتار ایکسپریس میں لاگ اِن کریں",
    lead: "ہم آپ کو ای میل پر 6 ہندسوں کا کوڈ بھیجیں گے۔ پاس ورڈ کی ضرورت نہیں۔",
    email: "ای میل ایڈریس",
    sendCode: "کوڈ بھیجیں",
    codeTitle: "اپنا کوڈ لکھیں",
    codeLead: "ہم نے 6 ہندسوں کا کوڈ بھیجا ہے:",
    code: "6 ہندسوں کا کوڈ",
    verify: "لاگ اِن",
    other: "دوسری ای میل استعمال کریں",
    resend: "نیا کوڈ بھیجیں",
    switchTo: "English",
    trust: "آپ کا کوڈ 10 منٹ تک چلتا ہے۔ یہ کوڈ کسی کو نہ بتائیں۔",
    help: "مدد چاہیے؟ واٹس ایپ کریں:",
    tabSignin: "لاگ اِن",
    tabSignup: "نیا سیلر اکاؤنٹ",
    signupTitle: "اپنا سیلر اکاؤنٹ بنائیں",
    signupLead:
      "اپنا نام اور ای میل لکھیں۔ ہم تصدیق کے لیے 6 ہندسوں کا کوڈ بھیجیں گے، پھر ہماری ٹیم آپ کی دکان کا سیٹ اپ مکمل کرنے کے لیے کال کرے گی۔",
    name: "آپ کا پورا نام",
    createSend: "اکاؤنٹ بنائیں اور کوڈ بھیجیں",
    errors: {
      name: "اپنا پورا نام لکھیں (کم از کم 2 حروف)۔",
      noaccount: "اس ای میل سے ابھی کوئی اکاؤنٹ نہیں۔ نیچے سے سیلر اکاؤنٹ بنائیں۔",
      email: "درست ای میل ایڈریس لکھیں۔",
      code: "ای میل میں آیا ہوا 6 ہندسوں کا کوڈ لکھیں۔",
      wrong: "یہ کوڈ درست نہیں۔ تازہ ای میل دیکھیں یا نیا کوڈ منگوائیں۔",
      busy: "بہت زیادہ کوششیں۔ چند منٹ بعد دوبارہ کوشش کریں۔",
      failed: "کوڈ نہیں بھیجا جا سکا۔ ایک منٹ بعد دوبارہ کوشش کریں۔",
    },
  },
} as const;

export type Lang = keyof typeof LOGIN_TEXT;
export type LoginError = keyof (typeof LOGIN_TEXT)["en"]["errors"];
export const isLang = (v: unknown): v is Lang => v === "en" || v === "ur";
export const isLoginError = (v: unknown): v is LoginError =>
  typeof v === "string" && Object.hasOwn(LOGIN_TEXT.en.errors, v);
