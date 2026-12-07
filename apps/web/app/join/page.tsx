import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { JOIN_KINDS, JOIN_TEXT } from "../../lib/join-text";

export const metadata: Metadata = {
  title: "Work with us: rider, outlet or hub partner",
  description:
    "Become a Raftaar Express rider, open an outlet in your shop or run a hub in your city.",
};

/** All ways to join (T-125). */
export default async function JoinPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = JOIN_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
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
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
