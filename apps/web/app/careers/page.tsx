import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { CAREERS_TEXT, parseOpenings } from "../../lib/careers";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = {
  title: "Careers",
  description:
    "Jobs and freelance work at Raftaar Express: riders, hub and outlet staff, office and support, shop partners.",
};

/** Careers: every open position with who can apply and where to apply. */
export default async function CareersPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const other = lang === "ur" ? "en" : "ur";
  const t = CAREERS_TEXT[lang];
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("job_openings")
    .select(
      "id, slug, work_type, title_en, title_ur, summary_en, summary_ur, eligibility_en, eligibility_ur, apply_path",
    )
    .eq("active", true)
    .order("sort");
  const openings = parseOpenings(data);
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 900 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "flex-end" }}>
          <Link className="rx-langswitch" lang={other} href={`/careers?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead">{t.lead}</p>
        {openings.length === 0 ? <p>{t.none}</p> : null}
        {openings.map((o) => (
          <section key={o.id} className="rx-card" style={{ marginTop: 16 }}>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {o.title[lang]} <span className="rx-chip">{t.work[o.workType]}</span>
            </h2>
            <p>{o.summary[lang]}</p>
            {o.eligibility[lang].length > 0 ? (
              <>
                <strong>{t.eligibility}</strong>
                <ul>
                  {o.eligibility[lang].map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </>
            ) : null}
            <Link
              className="rx-btn rx-btn--primary"
              href={o.applyPath ? `${o.applyPath}?lang=${lang}` : `/careers/${o.slug}?lang=${lang}`}
            >
              {t.apply}
            </Link>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
