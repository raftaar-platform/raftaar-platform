/**
 * Brand and contact details shown in every video (T-096). Business contacts only.
 * Must match apps/web/lib/public/contact.ts; a test checks that they agree.
 */
export const BRAND = {
  indigo: "#2E0970",
  indigoNight: "#0F0329",
  indigoBright: "#4A1A9E",
  red: "#EC0702",
  redDark: "#A30500",
  orange: "#FA7B0A",
  amber: "#FE9915",
  paper: "#FFFFFF",
  mist: "#F4F2FA",
} as const;

export const CONTACT = {
  phoneDisplay: "+92 317 6468573",
  email: "info@raftaarexpress.pk",
  website: "raftaarexpress.pk",
} as const;

/** Platform names only: we do not redraw other companies' logos. */
export const SOCIAL = ["Facebook", "Instagram", "TikTok", "YouTube", "LinkedIn"] as const;

/**
 * Official icon files, if supplied from each platform's own brand-resources page (placed in
 * public/social/). null = show the platform name as a badge instead.
 */
export const SOCIAL_ICON: Record<(typeof SOCIAL)[number], string | null> = {
  Facebook: null,
  Instagram: null,
  TikTok: null,
  YouTube: null,
  LinkedIn: null,
};

export const FONT_EN = "RxInter, Inter, 'Segoe UI', Arial, sans-serif";
export const FONT_UR = "RxNastaliq, 'Noto Nastaliq Urdu', serif";

/** Fixed on-screen words, in both languages. Urdu proofread for spelling. */
export const LABELS = {
  en: {
    update: (n: number) => `Update #${n}`,
    newTag: "NEW",
    checks: "automated checks passing",
    progress: (d: number, t: number) => `${d} of ${t} platform tasks done`,
    built: "Built in Pakistan, in public",
    tagline: "Fast. Safe. Trusted delivery.",
    call: "Call / WhatsApp",
    email: "Email",
    web: "Website",
    follow: "Follow us everywhere",
  },
  ur: {
    update: (n: number) => `اپڈیٹ نمبر ${n}`,
    newTag: "نیا",
    checks: "خودکار جانچیں کامیاب",
    progress: (d: number, t: number) => `پلیٹ فارم کے ${t} میں سے ${d} کام مکمل`,
    built: "پاکستان میں، سب کے سامنے تیار ہو رہا ہے",
    tagline: "تیز، محفوظ اور بھروسے والی ڈیلیوری",
    call: "کال / واٹس ایپ",
    email: "ای میل",
    web: "ویب سائٹ",
    follow: "ہر جگہ ہمیں فالو کریں",
  },
} as const;
