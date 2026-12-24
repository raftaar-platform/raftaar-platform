import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CUSTOMER_REFERRAL } from "@raftaar/domain";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { SITE_URL } from "../../../lib/public/site-map";
import { rs } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { applyCustomerCode } from "./actions";

export const metadata: Metadata = { title: "Invite a friend", robots: { index: false } };
export const dynamic = "force-dynamic";

const C = CUSTOMER_REFERRAL;

const T = {
  ur: {
    title: "دوست کو دعوت دیں",
    lead: `آپ کا دوست اپنی پہلی بکنگ پر ${rs(C.newcomerCreditMinor)} کم دے گا۔ اس کا پہلا پارسل ڈیلیور اور ادا ہونے پر آپ کو ${rs(C.referrerCreditMinor)} کا کریڈٹ ملے گا، جو آپ کی اگلی بکنگ سے کٹ جائے گا۔`,
    code: "آپ کا کوڈ",
    share: "واٹس ایپ پر بھیجیں",
    credit: "آپ کا کریڈٹ",
    creditHint: "ہر بکنگ پر زیادہ سے زیادہ Rs 50 کم ہوتے ہیں۔",
    invited: "آپ کے بلائے ہوئے دوست",
    none: "ابھی کوئی نہیں۔",
    use: "کیا آپ کو کسی نے بلایا؟ کوڈ لکھیں",
    useBtn: "کوڈ لگائیں",
    back: "پارسل بھیجیں",
    other: "English",
    wa: (c: string, l: string) =>
      `رفتار ایکسپریس سے گھر سے پارسل بھیجیں — پہلی بکنگ پر ${rs(C.newcomerCreditMinor)} کم۔ میرا کوڈ ${c}: ${l}`,
    status: {
      PENDING: "پہلے پارسل کا انتظار",
      REWARDED: "کریڈٹ مل گیا",
      CAPPED: "اس مہینے کی حد پوری",
    } as Record<string, string>,
    r: {
      ok: `کوڈ لگ گیا۔ آپ کی پہلی بکنگ ${rs(C.newcomerCreditMinor)} کم میں ہوگی۔`,
      code: "یہ کوڈ نہیں ملا۔ حروف دوبارہ دیکھیں۔",
      already: "آپ پہلے ہی ایک کوڈ لگا چکے ہیں۔",
      too_late: "کوڈ صرف پہلی بکنگ سے پہلے اور اکاؤنٹ بننے کے 30 دن کے اندر لگ سکتا ہے۔",
      self: "اپنا کوڈ نہیں لگ سکتا۔",
      ring: "دو لوگ ایک دوسرے کو ریفر نہیں کر سکتے۔",
      error: "محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔",
    } as Record<string, string>,
  },
  en: {
    title: "Invite a friend",
    lead: `Your friend pays ${rs(C.newcomerCreditMinor)} less on their first booking. When their first parcel is delivered and paid, you get ${rs(C.referrerCreditMinor)} credit off your next booking.`,
    code: "Your code",
    share: "Share on WhatsApp",
    credit: "Your credit",
    creditHint: "Up to Rs 50 comes off each booking.",
    invited: "Friends you invited",
    none: "None yet.",
    use: "Were you invited? Enter the code",
    useBtn: "Use code",
    back: "Send a parcel",
    other: "اردو",
    wa: (c: string, l: string) =>
      `Send parcels from home with Raftaar Express — ${rs(C.newcomerCreditMinor)} off your first booking. My code ${c}: ${l}`,
    status: {
      PENDING: "Waiting for their first parcel",
      REWARDED: "Credit received",
      CAPPED: "Monthly limit reached",
    } as Record<string, string>,
    r: {
      ok: `Code applied. Your first booking is ${rs(C.newcomerCreditMinor)} less.`,
      code: "That code was not found. Check the letters and try again.",
      already: "You have already used a code.",
      too_late: "Codes work only before your first booking and within 30 days of signing up.",
      self: "You cannot use your own code.",
      ring: "Two people cannot refer each other.",
      error: "Could not save. Try again.",
    } as Record<string, string>,
  },
} as const;

/** Customer: invite a friend, Rs 50 each (T-074, ADR 0038). */
export default async function CustomerRefer({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = T[lang];
  const ref = typeof sp.ref === "string" ? sp.ref : "";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/send?lang=${lang}${ref ? `&ref=${encodeURIComponent(ref)}` : ""}`);

  const [{ data: code }, { data: refs }, { data: credits }] = await Promise.all([
    supabase.rpc("my_customer_referral_code"),
    supabase
      .from("customer_referrals")
      .select("referred_profile_id, referrer_profile_id, status, created_at")
      .order("created_at", { ascending: false }),
    supabase.from("customer_credits").select("amount_minor").eq("profile_id", user.id),
  ]);
  const mine = String(code ?? "");
  const list = (refs ?? []) as {
    referred_profile_id: string;
    referrer_profile_id: string;
    status: string;
    created_at: string;
  }[];
  const invited = list.filter((r) => r.referrer_profile_id === user.id);
  const usedCode = list.some((r) => r.referred_profile_id === user.id);
  const balance = ((credits ?? []) as { amount_minor: number }[]).reduce(
    (s, c) => s + c.amount_minor,
    0,
  );
  const link = `${SITE_URL}/send/refer?ref=${mine}`;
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
          <Link href={`/send?lang=${lang}`}>{t.back}</Link>
          <Link href={`/send/refer?lang=${lang === "ur" ? "en" : "ur"}`}>{t.other}</Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-muted">{t.lead}</p>
        {result ? <Banner tone={sp.r === "ok" ? "success" : "info"}>{result}</Banner> : null}

        {!usedCode ? (
          <form
            action={applyCustomerCode}
            className="rx-card rx-crates__box"
            style={{ marginTop: 12 }}
          >
            <input type="hidden" name="lang" value={lang} />
            <label className="rx-field">
              <span className="rx-field__label">{t.use}</span>
              <input
                className="rx-input rx-ltr"
                name="code"
                required
                maxLength={10}
                placeholder="RC-…"
                defaultValue={ref || undefined}
              />
            </label>
            <button className="rx-btn rx-btn--secondary" type="submit">
              {t.useBtn}
            </button>
          </form>
        ) : null}

        <h2 className="rx-h3">{t.credit}</h2>
        <p className="rx-ltr" style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>
          {rs(balance)}
        </p>
        <p className="rx-field__hint">{t.creditHint}</p>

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

        <h2 className="rx-h3">
          {t.invited} ({invited.length})
        </h2>
        {invited.length === 0 ? <p>{t.none}</p> : null}
        <ul>
          {invited.map((r) => (
            <li key={r.referred_profile_id}>
              <span className="rx-ltr">{new Date(r.created_at).toLocaleDateString("en-PK")}</span> ·{" "}
              {t.status[r.status] ?? r.status}
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
