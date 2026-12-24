import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { StatusChip } from "../../components/ui/StatusChip";
import { TrackForm } from "../../components/ui/TrackForm";
import { AWB_MESSAGES, checkAwb } from "../../lib/shared/awb-input";
import { STATUS } from "../../lib/shared/status";
import { trackParcel, type TrackResult } from "../../lib/public/tracking";

export const metadata: Metadata = pageMeta("/track", "Track your parcel");

const T = {
  en: {
    title: "Track your parcel",
    lead: "Enter the 14-character tracking number from your booking email or the parcel label.",
    from: "From",
    to: "To",
    delivered: "Delivered on",
    journey: "Journey",
    notFound: (awb: string) =>
      `We couldn't find ${awb} yet. If it was booked just now, try again in a few minutes. Updates also arrive by email.`,
    busy: "Too many lookups right now. Please wait a minute and try again.",
    down: "Tracking is temporarily unavailable. Please try again shortly.",
    privacy: "For privacy, this page never shows names, phone numbers, addresses or amounts.",
    lang: "اردو",
  },
  ur: {
    title: "اپنا پارسل ٹریک کریں",
    lead: "بکنگ ای میل یا پارسل کے لیبل پر لکھا 14 حرفی ٹریکنگ نمبر لکھیں۔",
    from: "کہاں سے",
    to: "کہاں تک",
    delivered: "ڈیلیوری کی تاریخ",
    journey: "سفر",
    notFound: (awb: string) =>
      `${awb} ابھی نہیں ملا۔ اگر ابھی بک ہوا ہے تو چند منٹ بعد دوبارہ دیکھیں۔ اطلاعات ای میل پر بھی آتی ہیں۔`,
    busy: "اس وقت بہت زیادہ تلاش ہو رہی ہے۔ ایک منٹ بعد دوبارہ کوشش کریں۔",
    down: "ٹریکنگ عارضی طور پر دستیاب نہیں۔ تھوڑی دیر بعد کوشش کریں۔",
    privacy: "رازداری کے لیے یہ صفحہ کبھی نام، فون نمبر، پتہ یا رقم نہیں دکھاتا۔",
    lang: "English",
  },
} as const;

interface TrackPageProps {
  readonly searchParams: Promise<{
    readonly awb?: string | string[];
    readonly lang?: string | string[];
  }>;
}

function when(iso: string, lang: "en" | "ur"): string {
  return new Date(iso).toLocaleString(lang === "ur" ? "ur-PK" : "en-PK", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });
}

export default async function TrackPage({ searchParams }: TrackPageProps) {
  const params = await searchParams;
  const raw = Array.isArray(params.awb) ? (params.awb[0] ?? "") : (params.awb ?? "");
  const lang = params.lang === "ur" ? "ur" : "en";
  const t = T[lang];
  const asked = raw.length > 0;
  const check = checkAwb(raw);
  const result: TrackResult | null = check.ok ? await trackParcel(check.awb) : null;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ maxWidth: 760 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end", margin: 0 }}>
          <Link
            className="rx-langswitch"
            lang={lang === "ur" ? "en" : "ur"}
            href={`/track?${new URLSearchParams({ lang: lang === "ur" ? "en" : "ur", ...(raw ? { awb: raw } : {}) }).toString()}`}
          >
            {t.lang}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead" style={{ marginBottom: 24 }}>
          {t.lead}
        </p>
        <TrackForm defaultValue={check.ok ? check.awb : raw.slice(0, 14)} lang={lang} />

        <div style={{ marginTop: 24, display: "grid", gap: 16 }}>
          {asked && !check.ok ? <Banner tone="danger">{AWB_MESSAGES[check.reason]}</Banner> : null}
          {result && !result.found ? (
            <Banner
              tone={
                result.error === "RATE_LIMITED" || result.error === "UNAVAILABLE"
                  ? "warning"
                  : "info"
              }
            >
              {result.error === "RATE_LIMITED"
                ? t.busy
                : result.error === "UNAVAILABLE"
                  ? t.down
                  : t.notFound(check.ok ? check.awb : raw)}
            </Banner>
          ) : null}
          {result && result.found ? (
            <section className="rx-parcel" aria-label={result.awb}>
              <div className="rx-parcel__head">
                <div className="rx-parcel__awb rx-ltr">{result.awb}</div>
                <StatusChip state={result.state} lang={lang} />
              </div>
              <dl className="rx-track-facts">
                <div>
                  <dt>{t.from}</dt>
                  <dd>{result.origin_city ?? "—"}</dd>
                </div>
                <div>
                  <dt>{t.to}</dt>
                  <dd>{result.destination_city ?? "—"}</dd>
                </div>
                {result.linehaul && (result.linehaul.bilty || result.linehaul.carrier) ? (
                  <div>
                    <dt>{lang === "ur" ? "بس / ٹرک" : "Bus / truck"}</dt>
                    <dd>
                      {result.linehaul.carrier ?? ""}
                      {result.linehaul.bilty ? (
                        <>
                          {result.linehaul.carrier ? " · " : ""}
                          {lang === "ur" ? "بلٹی" : "Bilty"}{" "}
                          <span className="rx-ltr">{result.linehaul.bilty}</span>
                        </>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {result.delivered_at ? (
                  <div>
                    <dt>{t.delivered}</dt>
                    <dd>{when(result.delivered_at, lang)}</dd>
                  </div>
                ) : null}
              </dl>
              <h2 className="rx-card__title" style={{ marginTop: 8 }}>
                {t.journey}
              </h2>
              <ol className="rx-timeline">
                {[...result.events].reverse().map((e, i) => (
                  <li key={`${e.at}-${i}`} className={i === 0 ? "is-now" : ""}>
                    <strong>{lang === "ur" ? STATUS[e.state].ur : STATUS[e.state].en}</strong>
                    <span>
                      {when(e.at, lang)}
                      {e.city ? ` · ${e.city}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
              <p style={{ fontSize: 13, color: "#6B5F8A", margin: "16px 0 0" }}>{t.privacy}</p>
            </section>
          ) : null}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
