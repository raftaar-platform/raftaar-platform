import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "../../../components/JsonLd";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { GUIDES, guideBySlug } from "../../../lib/public/guides";
import { SITE_URL } from "../../../lib/public/site-map";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly slug: string }>;
}): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  return g
    ? {
        title: g.title,
        description: g.description,
        alternates: { canonical: `/guides/${g.slug}` },
        openGraph: {
          type: "article",
          title: g.title,
          description: g.description,
          url: `${SITE_URL}/guides/${g.slug}`,
        },
      }
    : {};
}

/** One guide, with Article and FAQPage structured data. */
export default async function GuidePage({
  params,
}: {
  readonly params: Promise<{ readonly slug: string }>;
}) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const url = `${SITE_URL}/guides/${g.slug}`;
  return (
    <>
      <SiteHeader />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: g.title,
          description: g.description,
          datePublished: g.published,
          dateModified: g.updated,
          inLanguage: "en-PK",
          mainEntityOfPage: url,
          author: { "@type": "Organization", name: "Raftaar Express", url: SITE_URL },
          publisher: { "@type": "Organization", name: "Raftaar Express", url: SITE_URL },
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: g.faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }}
      />
      <main className="rx-container rx-section" style={{ paddingTop: 24, maxWidth: 760 }}>
        <p>
          <Link href="/guides">← All guides</Link>
        </p>
        <article>
          <p className="rx-field__hint">Updated {g.updated}</p>
          <h1 className="rx-h2">{g.title}</h1>
          <p className="rx-urdu" lang="ur" dir="rtl">
            {g.titleUr}
          </p>
          <p className="rx-lead">{g.description}</p>
          {g.sections.map((s) => (
            <section key={s.h}>
              <h2 className="rx-h3">{s.h}</h2>
              {s.p.map((p) => (
                <p key={p.slice(0, 40)}>{p}</p>
              ))}
            </section>
          ))}
          <section>
            <h2 className="rx-h3">Questions</h2>
            {g.faqs.map((f) => (
              <div key={f.q}>
                <h3 style={{ fontSize: "1.05rem", marginBottom: 4 }}>{f.q}</h3>
                <p>{f.a}</p>
              </div>
            ))}
          </section>
          <p style={{ marginTop: 24 }}>
            <Link href={g.cta.href} className="rx-btn rx-btn--brand">
              {g.cta.label}
            </Link>
          </p>
          {g.audience === "sellers" && g.slug.startsWith("cod-tax") ? (
            <p className="rx-field__hint">
              General information, not tax advice. Ask your tax adviser about your own case.
            </p>
          ) : null}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
