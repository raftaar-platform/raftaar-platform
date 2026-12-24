/** Careers and newsroom (founder request 8 Dec 2026): parsing and texts. Rules live in SQL. */

export type WorkType = "job" | "freelance" | "job_or_freelance" | "partner";
export type Lang = "en" | "ur";

export interface JobOpening {
  readonly id: string;
  readonly slug: string;
  readonly workType: WorkType;
  readonly title: { readonly en: string; readonly ur: string };
  readonly summary: { readonly en: string; readonly ur: string };
  readonly eligibility: { readonly en: readonly string[]; readonly ur: readonly string[] };
  readonly applyPath: string | null;
}

export interface NewsPost {
  readonly slug: string;
  readonly title: { readonly en: string; readonly ur: string };
  readonly summary: { readonly en: string; readonly ur: string };
  readonly body: { readonly en: string; readonly ur: string };
  readonly publishedAt: string | null;
}

const WORK: readonly WorkType[] = ["job", "freelance", "job_or_freelance", "partner"];
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strs = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const rows = (v: unknown) =>
  Array.isArray(v)
    ? (v.filter((x) => x && typeof x === "object") as Record<string, unknown>[])
    : [];

export function parseOpenings(v: unknown): JobOpening[] {
  return rows(v)
    .map((o) => ({
      id: str(o.id),
      slug: str(o.slug),
      workType: (WORK.includes(o.work_type as WorkType) ? o.work_type : "job") as WorkType,
      title: { en: str(o.title_en), ur: str(o.title_ur) },
      summary: { en: str(o.summary_en), ur: str(o.summary_ur) },
      eligibility: { en: strs(o.eligibility_en), ur: strs(o.eligibility_ur) },
      applyPath:
        typeof o.apply_path === "string" && o.apply_path.startsWith("/apply/")
          ? o.apply_path
          : null,
    }))
    .filter((o) => o.id && o.slug && o.title.en);
}

export function parseNews(v: unknown): NewsPost[] {
  return rows(v)
    .map((o) => ({
      slug: str(o.slug),
      title: { en: str(o.title_en), ur: str(o.title_ur) },
      summary: { en: str(o.summary_en), ur: str(o.summary_ur) },
      body: { en: str(o.body_en), ur: str(o.body_ur) },
      publishedAt: typeof o.published_at === "string" ? o.published_at : null,
    }))
    .filter((p) => p.slug && p.title.en);
}

/** Plain text written in the admin form → paragraphs (blank line = new paragraph). No HTML. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** "One per line" admin field → list (max 12, trimmed, empty lines dropped). */
export function lines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
}

export const SLUG = /^[a-z0-9][a-z0-9-]{2,59}$/;

export type CareerError =
  "signin" | "name" | "phone" | "city" | "details" | "cv" | "closed" | "many" | "failed";

export function careerErrorFrom(message: string | null | undefined): CareerError {
  const m = message ?? "";
  if (m.includes("SIGN_IN_REQUIRED")) return "signin";
  if (m.includes("NAME_REQUIRED")) return "name";
  if (m.includes("PHONE_REQUIRED")) return "phone";
  if (m.includes("UNKNOWN_CITY")) return "city";
  if (m.includes("DETAILS_REQUIRED")) return "details";
  if (m.includes("CV_REQUIRED")) return "cv";
  if (m.includes("NOT_OPEN")) return "closed";
  if (m.includes("TOO_MANY")) return "many";
  return "failed";
}

export const CAREERS_TEXT = {
  en: {
    title: "Careers at Raftaar Express",
    lead: "Jobs and freelance work in Pakistan's new courier. Read the requirements, then apply online.",
    work: {
      job: "Job",
      freelance: "Freelance",
      job_or_freelance: "Job or freelance",
      partner: "Partner",
    },
    eligibility: "Who can apply",
    apply: "Apply now",
    details: "Details and apply",
    none: "No openings right now. Please check again soon.",
    back: "All openings",
    signIn: "Step 1: confirm your email",
    signInHint: "We send a 6-digit code. Then fill the form.",
    yourName: "Full name",
    email: "Email",
    sendCode: "Send code",
    form: "Step 2: your application",
    phone: "Mobile (03xx xxxxxxx)",
    city: "City",
    education: "Highest education (e.g. Intermediate, BS Commerce)",
    experience: "Years of experience",
    cv: "CV (PDF or photo, up to 5 MB)",
    note: "Anything else (optional)",
    submit: "Submit application",
    sent: (ref: string) => `Application received: ${ref}. We will contact you by phone or email.`,
    yours: "Your applications",
    status: {
      NEW: "Received",
      SHORTLISTED: "Shortlisted",
      REJECTED: "Not selected",
      HIRED: "Hired",
    },
    errors: {
      signin: "Please confirm your email first.",
      name: "Write your full name.",
      phone: "Write a mobile number like 0300 1234567.",
      city: "Choose your city.",
      details: "Write your education and years of experience.",
      cv: "Attach your CV (PDF, JPG or PNG, up to 5 MB).",
      closed: "This opening is closed.",
      many: "Too many applications today. Try again tomorrow.",
      failed: "Could not send. Please try again.",
    },
  },
  ur: {
    title: "رفتار ایکسپریس میں کیریئر",
    lead: "پاکستان کی نئی کورئیر کمپنی میں نوکری اور فری لانس کام۔ شرائط پڑھیں، پھر آن لائن اپلائی کریں۔",
    work: {
      job: "نوکری",
      freelance: "فری لانس",
      job_or_freelance: "نوکری یا فری لانس",
      partner: "پارٹنر",
    },
    eligibility: "کون اپلائی کر سکتا ہے",
    apply: "ابھی اپلائی کریں",
    details: "تفصیل اور اپلائی",
    none: "اس وقت کوئی آسامی نہیں۔ جلد دوبارہ دیکھیں۔",
    back: "تمام آسامیاں",
    signIn: "پہلا قدم: اپنی ای میل کی تصدیق",
    signInHint: "ہم 6 ہندسوں کا کوڈ بھیجیں گے، پھر فارم بھریں۔",
    yourName: "پورا نام",
    email: "ای میل",
    sendCode: "کوڈ بھیجیں",
    form: "دوسرا قدم: آپ کی درخواست",
    phone: "موبائل (03xx xxxxxxx)",
    city: "شہر",
    education: "سب سے زیادہ تعلیم (مثلاً انٹرمیڈیٹ، بی ایس کامرس)",
    experience: "تجربہ (سال)",
    cv: "سی وی (PDF یا تصویر، 5 MB تک)",
    note: "کوئی اور بات (اختیاری)",
    submit: "درخواست بھیجیں",
    sent: (ref: string) => `درخواست موصول ہو گئی: ${ref}۔ ہم فون یا ای میل پر رابطہ کریں گے۔`,
    yours: "آپ کی درخواستیں",
    status: { NEW: "موصول", SHORTLISTED: "شارٹ لسٹ", REJECTED: "منتخب نہیں", HIRED: "منتخب" },
    errors: {
      signin: "پہلے اپنی ای میل کی تصدیق کریں۔",
      name: "اپنا پورا نام لکھیں۔",
      phone: "موبائل نمبر لکھیں، جیسے 0300 1234567۔",
      city: "اپنا شہر چنیں۔",
      details: "اپنی تعلیم اور تجربہ لکھیں۔",
      cv: "اپنی سی وی لگائیں (PDF، JPG یا PNG، 5 MB تک)۔",
      closed: "یہ آسامی بند ہو چکی ہے۔",
      many: "آج بہت زیادہ درخواستیں ہو گئیں۔ کل دوبارہ کوشش کریں۔",
      failed: "نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔",
    },
  },
} as const;

export const NEWS_TEXT = {
  en: {
    title: "Newsroom",
    lead: "News and announcements from Raftaar Express.",
    none: "No news yet.",
    back: "All news",
    read: "Read more",
  },
  ur: {
    title: "نیوز روم",
    lead: "رفتار ایکسپریس کی خبریں اور اعلانات۔",
    none: "ابھی کوئی خبر نہیں۔",
    back: "تمام خبریں",
    read: "مزید پڑھیں",
  },
} as const;

export function pkDateLong(iso: string | null, lang: Lang): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(lang === "ur" ? "ur-PK" : "en-PK", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
