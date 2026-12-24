import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { SellerNav } from "../../../components/seller/SellerNav";
import { isSellerSection, SECTION_TEXT, sectionHref } from "../../../lib/seller/seller-sections";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Seller", robots: { index: false } };

interface Props {
  readonly params: Promise<{ readonly section: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}

/** Seller menu pages that are not built yet: a clear note of what is coming, never a dead button. */
export default async function SellerSectionPage({ params, searchParams }: Props) {
  const { section } = await params;
  if (!isSellerSection(section)) notFound();
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { lang: q } = await searchParams;
  const lang: "en" | "ur" = q === "en" ? "en" : "ur";
  const t = SECTION_TEXT[lang];
  const s = t[section];

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active={section} />
          <div className="rx-dash__main">
            <h1 className="rx-h2" style={{ marginTop: 0 }}>
              {s.title}
            </h1>
            <section className="rx-card">
              <span className="rx-tag">{t.soon}</span>
              <p className="rx-lead" style={{ marginTop: 12 }}>
                {s.body}
              </p>
              <Link href={sectionHref("", lang)} className="rx-btn rx-btn--secondary">
                {t.back}
              </Link>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
