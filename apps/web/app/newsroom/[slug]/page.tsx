import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { NEWS_TEXT, paragraphs, parseNews, pkDateLong } from "../../../lib/public/careers";
import { supabaseServer } from "../../../lib/supabase/server";

const SLUG = /^[a-z0-9][a-z0-9-]{2,79}$/;

async function load(slug: string) {
  if (!SLUG.test(slug)) return undefined;
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("news_posts")
    .select("slug, title_en, title_ur, summary_en, summary_ur, body_en, body_ur, published_at")
    .eq("slug", slug)
    .eq("status", "PUBLISHED")
    .limit(1);
  return parseNews(data)[0];
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly slug: string }>;
}): Promise<Metadata> {
  const slug = (await params).slug;
  const p = await load(slug);
  return p
    ? {
        title: p.title.en,
        description: p.summary.en,
        alternates: { canonical: `/newsroom/${slug}` },
        openGraph: { type: "article", title: p.title.en, description: p.summary.en },
      }
    : {};
}

/** One news post. The body is plain text: paragraphs only, never HTML. */
export default async function NewsPostPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly slug: string }>;
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const p = await load(slug);
  if (!p) notFound();
  const lang = sp.lang === "en" ? "en" : "ur";
  const other = lang === "ur" ? "en" : "ur";
  const t = NEWS_TEXT[lang];
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 760 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <Link href={`/newsroom?lang=${lang}`}>← {t.back}</Link>
          <Link className="rx-langswitch" lang={other} href={`/newsroom/${p.slug}?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <article>
          <p className="rx-field__hint">{pkDateLong(p.publishedAt, lang)}</p>
          <h1 className="rx-h2">{p.title[lang] || p.title.en}</h1>
          <p className="rx-lead">{p.summary[lang] || p.summary.en}</p>
          {paragraphs(p.body[lang] || p.body.en).map((para) => (
            <p key={para.slice(0, 40)} style={{ whiteSpace: "pre-line" }}>
              {para}
            </p>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
