import type { Metadata } from "next";
import { pageMeta } from "../../lib/public/seo";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { NEWS_TEXT, parseNews, pkDateLong } from "../../lib/public/careers";
import { latestUpdates } from "../../lib/public/product-updates";
import SHIPPED from "../../lib/public/product-updates.data.json";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = pageMeta("/newsroom", "Newsroom");

/** Newsroom: published posts, newest first. */
export default async function NewsroomPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const other = lang === "ur" ? "en" : "ur";
  const t = NEWS_TEXT[lang];
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("news_posts")
    .select("slug, title_en, title_ur, summary_en, summary_ur, published_at")
    .eq("status", "PUBLISHED")
    .order("published_at", { ascending: false })
    .limit(50);
  const posts = parseNews(data);
  // T-534: what we shipped lately, from merged pull requests' public updates.
  const updates = latestUpdates(SHIPPED, 8);
  const W =
    lang === "ur"
      ? {
          title: "حال ہی میں کیا نیا آیا",
          lead: "ہر نئی سہولت لائیو ہوتے ہی یہاں نظر آتی ہے۔",
          news: "خبریں",
        }
      : {
          title: "What we shipped lately",
          lead: "Every new feature shows up here as soon as it is live.",
          news: "News",
        };
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 860 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "flex-end" }}>
          <Link className="rx-langswitch" lang={other} href={`/newsroom?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead">{t.lead}</p>
        {updates.length > 0 ? (
          <section aria-labelledby="shipped-h" style={{ marginTop: 8 }}>
            <h2 id="shipped-h" className="rx-h3">
              {W.title}
            </h2>
            <p className="rx-field__hint">{W.lead}</p>
            <div className="rx-shipped">
              {updates.map((u) => {
                const x = (lang === "ur" ? u.ur : null) ?? u.en;
                return (
                  <article key={u.id} className="rx-card rx-shipped__item">
                    <p className="rx-field__hint" style={{ marginTop: 0 }}>
                      {pkDateLong(u.mergedAt, lang)}
                    </p>
                    <h3 className="rx-h3" style={{ marginTop: 0 }}>
                      {x.headline}
                    </h3>
                    {x.hook ? <p>{x.hook}</p> : null}
                    {x.bullets.length ? (
                      <ul>
                        {x.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    ) : null}
                    {x.cta ? (
                      <a href={x.cta.href}>
                        {x.cta.label} {lang === "ur" ? "←" : "→"}
                      </a>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}
        <h2 className="rx-h3" style={{ marginTop: 24 }}>
          {W.news}
        </h2>
        {posts.length === 0 ? <p>{t.none}</p> : null}
        {posts.map((p) => (
          <article key={p.slug} className="rx-card" style={{ marginTop: 16 }}>
            <p className="rx-field__hint" style={{ marginTop: 0 }}>
              {pkDateLong(p.publishedAt, lang)}
            </p>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              <Link href={`/newsroom/${p.slug}?lang=${lang}`}>{p.title[lang] || p.title.en}</Link>
            </h2>
            <p>{p.summary[lang] || p.summary.en}</p>
            <Link href={`/newsroom/${p.slug}?lang=${lang}`}>{t.read} →</Link>
          </article>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
