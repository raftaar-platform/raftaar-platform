import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { TrackForm } from "../../components/ui/TrackForm";
import { AWB_MESSAGES, checkAwb } from "../../lib/shared/awb-input";
import { STATUS } from "../../lib/shared/status";
import { trackParcel, type TrackResult } from "../../lib/public/tracking";
import { nextStep, offRoute, stageOf, STAGES } from "../../lib/public/track-journey";
import { SITE_URL } from "../../lib/public/site-map";
import { expectedDelivery, pkClock } from "@raftaar/domain";
import { reportProblem } from "./actions";
import { isProblemError, PROBLEM_REASONS, PROBLEM_TEXT } from "../../lib/public/problem-report";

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
    progress: "Delivery progress",
    promised: "Promised by",
    expected: "Expected by",
    estimateNote: "Our estimate. The promised date is set when the rider picks it up.",
    lateCredited: "Late: the delivery fee has been refunded to the seller.",
    share: "Share on WhatsApp",
    shareText: "Track my Raftaar parcel:",
    help: "Need help?",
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
    progress: "ڈیلیوری کی پیش رفت",
    promised: "وعدے کی تاریخ",
    expected: "متوقع تاریخ",
    estimateNote: "یہ ہمارا اندازہ ہے۔ وعدے کی تاریخ رائیڈر کے پارسل اٹھانے پر طے ہوتی ہے۔",
    lateCredited: "تاخیر ہوئی: ڈیلیوری فیس سیلر کو واپس کر دی گئی ہے۔",
    share: "واٹس ایپ پر بھیجیں",
    shareText: "میرا رفتار پارسل ٹریک کریں:",
    help: "مدد چاہیے؟",
    lang: "English",
  },
} as const;

interface TrackPageProps {
  readonly searchParams: Promise<{
    readonly awb?: string | string[];
    readonly lang?: string | string[];
    readonly problem?: string | string[];
    readonly ref?: string | string[];
  }>;
}

function day(iso: string, lang: "en" | "ur"): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === "ur" ? "ur-PK" : "en-PK", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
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
  const pt = PROBLEM_TEXT[lang];
  const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
  const problem = pick(params.problem);
  const problemRef = /^RXP-\d{6,}$/.test(pick(params.ref)) ? pick(params.ref) : "";
  const problemError = isProblemError(problem) ? problem : null;
  const asked = raw.length > 0;
  const check = checkAwb(raw);
  const result: TrackResult | null = check.ok ? await trackParcel(check.awb) : null;
  const expected =
    result && result.found
      ? expectedDelivery({
          state: result.state,
          service: result.service ?? null,
          promisedOn: result.promised_on ?? null,
          ...pkClock(new Date()),
        })
      : null;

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
            <section className="rx-trk" aria-label={result.awb}>
              <div className={`rx-trk__hero rx-trk__hero--${STATUS[result.state].tone}`}>
                <p className="rx-trk__awb rx-ltr">{result.awb}</p>
                <p className="rx-trk__status" role="status">
                  {lang === "ur" ? STATUS[result.state].ur : STATUS[result.state].en}
                </p>
                <p className="rx-trk__next">{nextStep(result.state, lang)}</p>
                {expected ? (
                  <p className="rx-trk__promise">
                    {expected.kind === "promise" ? t.promised : t.expected}{" "}
                    <strong>{day(expected.day, lang)}</strong>
                    {expected.kind === "estimate" && !result.promised_on ? (
                      <span className="rx-trk__estimate">{t.estimateNote}</span>
                    ) : null}
                  </p>
                ) : null}
                {result.late_credited ? (
                  <p className="rx-trk__promise">
                    <span className="rx-trk__late">{t.lateCredited}</span>
                  </p>
                ) : null}
                <div className="rx-trk__route">
                  <span>
                    <small>{t.from}</small>
                    {result.origin_city ?? "—"}
                  </span>
                  <span className="rx-trk__line" aria-hidden="true" />
                  <span>
                    <small>{t.to}</small>
                    {result.destination_city ?? "—"}
                  </span>
                </div>
              </div>

              <ol
                className={`rx-trk__steps${offRoute(result.state) ? " is-off" : ""}`}
                aria-label={t.progress}
              >
                {STAGES.map((st, i) => {
                  const now = stageOf(result.state);
                  return (
                    <li
                      key={st.en}
                      className={i < now ? "is-done" : i === now ? "is-now" : ""}
                      aria-current={i === now ? "step" : undefined}
                    >
                      <span aria-hidden="true">{i < now ? "✓" : i + 1}</span>
                      {lang === "ur" ? st.ur : st.en}
                    </li>
                  );
                })}
              </ol>

              {(result.linehaul && (result.linehaul.bilty || result.linehaul.carrier)) ||
              result.delivered_at ? (
                <dl className="rx-track-facts">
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
              ) : null}

              <h2 className="rx-trk__h">{t.journey}</h2>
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

              <div className="rx-trk__help">
                <a
                  className="rx-btn rx-btn--secondary"
                  href={`https://wa.me/?text=${encodeURIComponent(`${t.shareText} ${SITE_URL}/track?awb=${result.awb}`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t.share}
                </a>
                <Link className="rx-btn rx-btn--ghost" href="/contact">
                  {t.help}
                </Link>
              </div>
              <div id="problem" className="rx-problem">
                {(problem === "sent" || problem === "already") && problemRef ? (
                  <Banner tone="success">
                    {problem === "sent" ? pt.sent(problemRef) : pt.already(problemRef)}
                  </Banner>
                ) : null}
                {problemError ? <Banner tone="danger">{pt.errors[problemError]}</Banner> : null}
                {problem === "sent" || problem === "already" ? null : (
                  <details open={problemError !== null}>
                    <summary className="rx-btn rx-btn--secondary">{pt.open}</summary>
                    <form action={reportProblem} className="rx-problem__form">
                      <input type="hidden" name="awb" value={result.awb} />
                      <input type="hidden" name="lang" value={lang} />
                      <p className="rx-field__hint">{pt.lead}</p>
                      <fieldset className="rx-problem__reasons">
                        <legend className="rx-field__label">{pt.reason}</legend>
                        {PROBLEM_REASONS.map((r) => (
                          <label key={r} className="rx-problem__reason">
                            <input type="radio" name="reason" value={r} required />
                            <span>{pt.reasons[r]}</span>
                          </label>
                        ))}
                      </fieldset>
                      <label className="rx-field">
                        <span className="rx-field__label">{pt.note}</span>
                        <textarea name="note" className="rx-input" rows={3} maxLength={500} />
                      </label>
                      <label className="rx-field">
                        <span className="rx-field__label">{pt.phone}</span>
                        <input
                          name="phone"
                          className="rx-input rx-ltr"
                          dir="ltr"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="0300 1234567"
                          required
                        />
                        <span className="rx-field__hint">{pt.phoneHint}</span>
                      </label>
                      <button type="submit" className="rx-btn rx-btn--primary">
                        {pt.send}
                      </button>
                    </form>
                  </details>
                )}
              </div>
              <p className="rx-trk__privacy">{t.privacy}</p>
            </section>
          ) : null}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
