import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { isReferralCode, normaliseReferralCode } from "@raftaar/domain";
import { JOIN_KINDS, JOIN_TEXT } from "../../lib/public/join-text";

export const metadata: Metadata = pageMeta("/join", "Work with us: rider, outlet or hub partner");

/** All ways to join (T-125). */
export default async function JoinPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly ref?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = JOIN_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  // T-074: an invitation link /join?ref=RX-XXXXXX shows the code to use after signing up.
  const rawRef = typeof sp.ref === "string" ? normaliseReferralCode(sp.ref) : "";
  const ref = isReferralCode(rawRef) ? rawRef : null;
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end" }}>
          <Link className="rx-langswitch" lang={other} href={`/join?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        {ref ? (
          <div className="rx-card rx-crates__box" style={{ marginBottom: 16 }}>
            <strong>
              {lang === "ur" ? "آپ کو دعوت ملی ہے" : "You were invited"}:{" "}
              <span className="rx-ltr">{ref}</span>
            </strong>
            <p style={{ margin: "6px 0 12px" }}>
              {lang === "ur"
                ? 'سیلر اکاؤنٹ بنائیں، پھر "سیلر کو دعوت" صفحے پر یہ کوڈ لکھیں: پہلے 10 ڈیلیور شدہ پارسلوں پر ہر ایک پر Rs 20 واپس۔'
                : 'Open a seller account, then enter this code on the "Invite a seller" page: Rs 20 back on each of your first 10 delivered parcels.'}
            </p>
            <Link className="rx-btn rx-btn--primary" href="/login?mode=signup">
              {lang === "ur" ? "سیلر اکاؤنٹ بنائیں" : "Open a seller account"}
            </Link>
          </div>
        ) : null}
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead">{t.lead}</p>
        <div className="rx-grid" style={{ ["--rx-min" as string]: "260px", marginTop: 24 }}>
          {JOIN_KINDS.map((k) => (
            <Link key={k} href={`/join/${k}?lang=${lang}`} className="rx-audience__card">
              <h3>{t.kinds[k].card}</h3>
              <p>{t.kinds[k].cardText}</p>
              <span className="rx-audience__cta">{t.kinds[k].title} →</span>
            </Link>
          ))}
          {/* T-300: everyday travellers carry sealed parcels on their usual route. */}
          <Link href={`/apply/carrier?lang=${lang}`} className="rx-audience__card">
            <h3>{lang === "ur" ? "سفر میں پارسل لے جائیں" : "Carry parcels on your trip"}</h3>
            <p>
              {lang === "ur"
                ? "شہروں کے درمیان سفر کرتے ہیں؟ اپنے راستے پر سیل بند پارسل لے جا کر کمائیں۔"
                : "Travel between cities? Earn by carrying sealed parcels on your usual route."}
            </p>
            <span className="rx-audience__cta">{lang === "ur" ? "درخواست دیں" : "Apply"} →</span>
          </Link>
          {/* T-577: nearby residents deliver small local orders on foot. */}
          <Link href={`/apply/walker?lang=${lang}`} className="rx-audience__card">
            <h3>{lang === "ur" ? "گھر کے قریب پیدل ڈیلیوری" : "Deliver on foot near home"}</h3>
            <p>
              {lang === "ur"
                ? "بازار کے قریب رہتے ہیں؟ چھوٹے پارسل پیدل پہنچا کر اپنے وقت پر کمائیں۔"
                : "Live near a bazaar? Earn in your own hours by walking small parcels to nearby buyers."}
            </p>
            <span className="rx-audience__cta">{lang === "ur" ? "درخواست دیں" : "Apply"} →</span>
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
