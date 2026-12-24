import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RIDER_REFERRAL } from "@raftaar/domain";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { SITE_URL } from "../../../lib/public/site-map";
import { rs } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { applyRiderCode } from "./actions";

export const metadata: Metadata = { title: "Invite a rider", robots: { index: false } };
export const dynamic = "force-dynamic";

const R = RIDER_REFERRAL;

const T = {
  ur: {
    title: "رائیڈر کو دعوت دیں",
    lead: `آپ کا بلایا ہوا رائیڈر ${R.referrerWindowDays} دن میں ${R.referrerMilestone} ڈیلیوریاں کرے تو آپ کو ${rs(R.referrerRewardMinor)} (${R.holdDays} دن کی جانچ کے بعد، جب اس نے سارا کیش جمع کرا دیا ہو)۔ اسے ${R.newcomerMilestone} ڈیلیوریوں پر ${rs(R.newcomerRewardMinor)}۔`,
    code: "آپ کا کوڈ",
    share: "واٹس ایپ پر بھیجیں",
    earned: "ریفرل سے کمائی",
    invited: "آپ کے بلائے ہوئے رائیڈر",
    none: "ابھی کوئی نہیں۔ کسی جاننے والے رائیڈر کو کوڈ بھیجیں۔",
    use: "کیا آپ کو کسی نے بلایا؟ کوڈ لکھیں",
    useBtn: "کوڈ لگائیں",
    back: "رائیڈر ایپ پر واپس",
    other: "English",
    wa: (c: string, l: string) =>
      `رفتار ایکسپریس کے ساتھ رائیڈر بنیں — ${R.newcomerMilestone} ڈیلیوریوں پر ${rs(R.newcomerRewardMinor)} بونس۔ میرا کوڈ ${c}: ${l}`,
    status: {
      PENDING: "شروع ہو گیا",
      HELD: `${R.referrerMilestone} ڈیلیوریاں مکمل — انعام ${R.holdDays} دن جانچ میں`,
      RELEASED: "انعام ادا ہو گیا",
      BLOCKED: "اہل نہیں",
      EXPIRED: `${R.referrerWindowDays} دن گزر گئے`,
    } as Record<string, string>,
    r: {
      ok: `کوڈ لگ گیا۔ ${R.newcomerMilestone} ڈیلیوریوں پر آپ کو ${rs(R.newcomerRewardMinor)} ملیں گے۔`,
      code: "یہ کوڈ نہیں ملا۔ حروف دوبارہ دیکھیں۔",
      already: "آپ پہلے ہی ایک کوڈ لگا چکے ہیں۔",
      too_late: "کوڈ صرف پہلے 30 دن میں اور پہلی ڈیلیوری سے پہلے لگ سکتا ہے۔",
      self: "اپنا کوڈ یا اسی فون یا شناختی کارڈ والے کا کوڈ نہیں لگ سکتا۔",
      ring: "دو رائیڈر ایک دوسرے کو ریفر نہیں کر سکتے۔",
      cap: "اس کوڈ کی اس مہینے کی حد پوری ہو گئی۔",
      error: "محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔",
    } as Record<string, string>,
  },
  en: {
    title: "Invite a rider",
    lead: `When a rider you invite makes ${R.referrerMilestone} deliveries within ${R.referrerWindowDays} days, you get ${rs(R.referrerRewardMinor)} in your payout (after a ${R.holdDays}-day check, once they have handed in all cash). They get ${rs(R.newcomerRewardMinor)} at ${R.newcomerMilestone} deliveries.`,
    code: "Your code",
    share: "Share on WhatsApp",
    earned: "Earned from referrals",
    invited: "Riders you invited",
    none: "None yet. Send your code to a rider you know.",
    use: "Were you invited? Enter the code",
    useBtn: "Use code",
    back: "Back to the rider app",
    other: "اردو",
    wa: (c: string, l: string) =>
      `Ride with Raftaar Express — ${rs(R.newcomerRewardMinor)} bonus at ${R.newcomerMilestone} deliveries. My code ${c}: ${l}`,
    status: {
      PENDING: "Getting started",
      HELD: `${R.referrerMilestone} deliveries done — reward on hold for ${R.holdDays} days`,
      RELEASED: "Reward paid",
      BLOCKED: "Not eligible",
      EXPIRED: `${R.referrerWindowDays} days passed`,
    } as Record<string, string>,
    r: {
      ok: `Code applied. You get ${rs(R.newcomerRewardMinor)} at ${R.newcomerMilestone} deliveries.`,
      code: "That code was not found. Check the letters and try again.",
      already: "You have already used a code.",
      too_late: "Codes work only in your first 30 days and before your first delivery.",
      self: "You cannot use your own code or one with the same phone or CNIC.",
      ring: "Two riders cannot refer each other.",
      cap: "This code has reached its limit for this month.",
      error: "Could not save. Try again.",
    } as Record<string, string>,
  },
} as const;

/** Rider: invite another rider and earn (T-074 (riders), ADR 0038). */
export default async function RiderRefer({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = T[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: rider } = await supabase
    .from("riders")
    .select("profile_id")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!rider) redirect(`/apply/rider?lang=${lang}`);

  const [{ data: code }, { data: refs }, { data: credits }] = await Promise.all([
    supabase.rpc("my_rider_referral_code"),
    supabase
      .from("rider_referrals")
      .select("referred_rider_id, referrer_rider_id, status, created_at")
      .order("created_at", { ascending: false }),
    supabase.from("rider_referral_credits").select("amount_minor").eq("rider_id", user.id),
  ]);
  const mine = String(code ?? "");
  const list = (refs ?? []) as {
    referred_rider_id: string;
    referrer_rider_id: string;
    status: string;
    created_at: string;
  }[];
  const invited = list.filter((r) => r.referrer_rider_id === user.id);
  const usedCode = list.some((r) => r.referred_rider_id === user.id);
  const earned = ((credits ?? []) as { amount_minor: number }[]).reduce(
    (s, c) => s + c.amount_minor,
    0,
  );
  const link = `${SITE_URL}/apply/rider?ref=${mine}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(t.wa(mine, link))}`;
  const result = typeof sp.r === "string" ? (t.r[sp.r] ?? null) : null;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
        style={{ paddingTop: 32, maxWidth: 720 }}
      >
        <p style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <Link href={`/rider?lang=${lang}`}>{t.back}</Link>
          <Link href={`/rider/refer?lang=${lang === "ur" ? "en" : "ur"}`}>{t.other}</Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-muted">{t.lead}</p>
        {result ? <Banner tone={sp.r === "ok" ? "success" : "info"}>{result}</Banner> : null}

        <section
          className="rx-card rx-crates__box"
          style={{ display: "grid", gap: 12, marginTop: 12 }}
        >
          <span className="rx-muted">{t.code}</span>
          <strong className="rx-ltr" style={{ fontSize: 32, letterSpacing: "0.08em" }}>
            {mine}
          </strong>
          <a className="rx-btn rx-btn--primary" href={wa} target="_blank" rel="noreferrer">
            {t.share}
          </a>
          <span className="rx-muted rx-ltr" style={{ overflowWrap: "anywhere" }}>
            {link}
          </span>
        </section>

        <h2 className="rx-h3">{t.earned}</h2>
        <p className="rx-ltr" style={{ fontSize: 24, fontWeight: 700 }}>
          {rs(earned)}
        </p>

        <h2 className="rx-h3">
          {t.invited} ({invited.length})
        </h2>
        {invited.length === 0 ? <p>{t.none}</p> : null}
        <ul>
          {invited.map((r) => (
            <li key={r.referred_rider_id}>
              <span className="rx-ltr">{new Date(r.created_at).toLocaleDateString("en-PK")}</span> ·{" "}
              {t.status[r.status] ?? r.status}
            </li>
          ))}
        </ul>

        {!usedCode ? (
          <form
            action={applyRiderCode}
            className="rx-card rx-crates__box"
            style={{ marginTop: 16 }}
          >
            <input type="hidden" name="lang" value={lang} />
            <label className="rx-field">
              <span className="rx-field__label">{t.use}</span>
              <input
                className="rx-input rx-ltr"
                name="code"
                required
                maxLength={10}
                placeholder="RD-…"
                defaultValue={typeof sp.ref === "string" ? sp.ref : undefined}
              />
            </label>
            <button className="rx-btn rx-btn--secondary" type="submit">
              {t.useBtn}
            </button>
          </form>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
