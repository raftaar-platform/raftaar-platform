import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { SUPABASE_URL, supabaseKey } from "../../../lib/supabase/config";
import { rate } from "./actions";

// Private page for one buyer: never indexed, link never sent to other sites.
export const metadata: Metadata = {
  title: "Rate your delivery",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

interface View {
  readonly awb: string;
  readonly shop: string;
  readonly rated: boolean;
}

async function load(token: string): Promise<View | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  try {
    const supabase = createClient(SUPABASE_URL, supabaseKey(), { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("rating_view", { p_token: token });
    if (error || !data) return null;
    const d = data as { awb?: unknown; shop?: unknown; rated?: unknown };
    return { awb: String(d.awb ?? ""), shop: String(d.shop ?? ""), rated: d.rated === true };
  } catch {
    return null;
  }
}

const T = {
  ur: {
    title: "آپ کی ڈیلیوری کیسی رہی؟",
    lead: (shop: string) => `${shop} کا پارسل۔ ایک سے پانچ ستارے دیں۔`,
    comment: "کچھ کہنا چاہیں تو (اختیاری)",
    send: "بھیجیں",
    thanks: "شکریہ! آپ کی رائے محفوظ ہو گئی۔",
    already: "اس ڈیلیوری کی ریٹنگ پہلے ہی ہو چکی ہے۔ شکریہ!",
    invalid: "یہ لنک کام نہیں کر رہا یا پرانا ہو گیا ہے۔",
    stars: "ایک سے پانچ تک ستارہ چنیں۔",
    error: "محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔",
    star: (n: number) => `${n} ستارے`,
    other: "English",
  },
  en: {
    title: "How was your delivery?",
    lead: (shop: string) => `Your parcel from ${shop}. Give one to five stars.`,
    comment: "Anything to add? (optional)",
    send: "Send",
    thanks: "Thank you! Your rating is saved.",
    already: "This delivery has already been rated. Thank you!",
    invalid: "This link does not work or has expired.",
    stars: "Choose one to five stars.",
    error: "Could not save. Please try again.",
    star: (n: number) => `${n} star${n === 1 ? "" : "s"}`,
    other: "اردو",
  },
} as const;

/** Buyer rates the delivery (T-535): five big star buttons, works without JavaScript. */
export default async function RatePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ token: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = T[lang];
  const r = typeof sp.r === "string" ? sp.r : null;
  const v = await load(token);
  const done = r === "ok" || r === "already" || v?.rated;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32, maxWidth: 560 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end" }}>
          <Link className="rx-langswitch" href={`/r/${token}?lang=${lang === "ur" ? "en" : "ur"}`}>
            {t.other}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        {!v ? (
          <Banner tone="warning">{t.invalid}</Banner>
        ) : done ? (
          <Banner tone="success">{r === "ok" ? t.thanks : t.already}</Banner>
        ) : (
          <form action={rate} className="rx-card" style={{ display: "grid", gap: 16 }}>
            <p style={{ margin: 0 }}>
              {t.lead(v.shop)} <span className="rx-ltr">{v.awb}</span>
            </p>
            {r === "stars" || r === "error" ? <Banner tone="danger">{t[r]}</Banner> : null}
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="lang" value={lang} />
            <label className="rx-field">
              <span className="rx-field__label">{t.comment}</span>
              <textarea className="rx-input" name="comment" rows={2} maxLength={300} dir="auto" />
            </label>
            <div className="rx-stars" role="group" aria-label={t.title}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className="rx-star"
                  type="submit"
                  name="stars"
                  value={n}
                  aria-label={t.star(n)}
                >
                  <span aria-hidden="true">{"★".repeat(n)}</span>
                </button>
              ))}
            </div>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
