import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { AddToCart } from "../../../components/market/AddToCart";
import { marketExpectedDay, pakistanNow, percentOff } from "@raftaar/domain";
import { marketProduct } from "../../../lib/market/browse";
import { MARKET_TEXT, dayLabel, langOf, one } from "../../../lib/market/browse-text";
import { RATE_CARD } from "../../../lib/public/public-info";
import { isUuid, rs } from "../../../lib/shared/format";

export const dynamic = "force-dynamic";

interface ProductPageProps {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) return { title: "Raftaar marketplace" };
  const p = await marketProduct(id);
  if (!p || p === "error") return { title: "Raftaar marketplace", robots: { index: false } };
  const title = `${p.title_en} — ${rs(p.price_minor)}`;
  const description = (
    p.description_en ??
    `${p.title_en} from ${p.shop}, delivered by Raftaar Express. Cash on delivery.`
  ).slice(0, 160);
  return {
    title,
    description,
    alternates: { canonical: `/market/${p.id}` },
    openGraph: {
      title,
      description,
      url: `https://raftaarexpress.pk/market/${p.id}`,
      type: "website",
    },
  };
}

/** Public product page (T-561): price, stock, delivery fee and expected day; add to cart (T-562). */
export default async function ProductPage({ params, searchParams }: ProductPageProps) {
  const { id } = await params;
  const sp = await searchParams;
  const lang = langOf(sp.lang);
  const t = MARKET_TEXT[lang];
  if (!isUuid(id)) notFound();
  const p = await marketProduct(id);
  const city = one(sp.city);
  const back = `/market?${new URLSearchParams({ ...(isUuid(city) ? { city } : {}), ...(lang === "en" ? { lang } : {}) }).toString()}`;
  const self = (l: "en" | "ur") =>
    `/market/${id}?${new URLSearchParams({ ...(isUuid(city) ? { city } : {}), ...(l === "en" ? { lang: l } : {}) }).toString()}`;

  const sameCity = p && p !== "error" ? !isUuid(city) || city === p.from_city_id : true;
  const now = pakistanNow(new Date());
  const day = marketExpectedDay(now.today, now.hour, sameCity);
  const fee = RATE_CARD[sameCity ? 0 : 1]?.rs[0] ?? 0;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32, maxWidth: 760 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between", gap: 12, margin: 0 }}>
          <Link href={back}>{t.back}</Link>
          <Link
            className="rx-langswitch"
            lang={lang === "ur" ? "en" : "ur"}
            href={self(lang === "ur" ? "en" : "ur")}
          >
            {t.switchTo}
          </Link>
        </p>
        {p === "error" ? <Banner tone="warning">{t.down}</Banner> : null}
        {p === null ? <Banner tone="info">{t.notFound}</Banner> : null}
        {p && p !== "error" ? (
          <article>
            <h1 className="rx-h2" dir="auto">
              {lang === "ur" ? (p.title_ur ?? p.title_en) : p.title_en}
            </h1>
            <p className="rx-mkt__price">
              <span className="rx-ltr">{rs(p.price_minor)}</span>{" "}
              {p.compare_at_minor ? (
                <span className="rx-mkt__was">
                  {t.was} <span className="rx-ltr">{rs(p.compare_at_minor)}</span>
                </span>
              ) : null}{" "}
              {percentOff(p.price_minor, p.compare_at_minor) ? (
                <span className="rx-chip">
                  {t.off(percentOff(p.price_minor, p.compare_at_minor) ?? 0)}
                </span>
              ) : null}
            </p>
            <p className="rx-mkt__meta">
              {p.stock === "out" ? t.out : p.stock === "low" ? t.low : t.inStock}
            </p>
            <dl className="rx-mkt__facts">
              <div>
                <dt>{t.expected}</dt>
                <dd>
                  <strong>{dayLabel(day, lang)}</strong>
                  <br />
                  <small className="rx-muted">{t.expectedNote}</small>
                </dd>
              </div>
              <div>
                <dt>{t.delivery}</dt>
                <dd>
                  {t.feeFrom} <span className="rx-ltr">Rs {fee}</span> {t.feeTail}
                </dd>
              </div>
              <div>
                <dt>{t.shop}</dt>
                <dd>
                  <span dir="auto">{p.shop}</span>
                  <br />
                  <small className="rx-muted">
                    {t.from(p.area ? `${p.area}, ${p.from_city}` : p.from_city)}
                  </small>
                </dd>
              </div>
              <div>
                <dt>{t.category}</dt>
                <dd>{lang === "ur" ? p.category.name_ur : p.category.name_en}</dd>
              </div>
              <div>
                <dt>{t.returnsLabel}</dt>
                <dd>{t.returns(p.return_days)}</dd>
              </div>
            </dl>
            {(
              lang === "ur"
                ? (p.description_ur ?? p.description_en)
                : (p.description_en ?? p.description_ur)
            ) ? (
              <section>
                <h2 className="rx-h3">{t.description}</h2>
                <p dir="auto" style={{ whiteSpace: "pre-line" }}>
                  {lang === "ur"
                    ? (p.description_ur ?? p.description_en)
                    : (p.description_en ?? p.description_ur)}
                </p>
              </section>
            ) : null}
            {p.stock === "out" ? (
              <Banner tone="info">{t.out}</Banner>
            ) : (
              <AddToCart
                lang={lang}
                cartHref={`/market/cart?${new URLSearchParams({ ...(isUuid(city) ? { city } : {}), ...(lang === "en" ? { lang } : {}) }).toString()}`}
                item={{
                  listing: p.id,
                  title: lang === "ur" ? (p.title_ur ?? p.title_en) : p.title_en,
                  priceMinor: p.price_minor,
                  shopKey: `${p.shop}|${p.from_city_id}`,
                }}
              />
            )}
          </article>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
