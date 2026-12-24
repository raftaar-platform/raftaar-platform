import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { percentOff } from "@raftaar/domain";
import { marketBrowse, marketCities, type MarketItem } from "../../lib/market/browse";
import { CART_TEXT } from "../../lib/market/cart-text";
import { MARKET_TEXT, langOf, one, type Lang } from "../../lib/market/browse-text";
import { pageMeta } from "../../lib/public/seo";
import { isUuid, rs } from "../../lib/shared/format";

export const metadata: Metadata = pageMeta("/market", "Raftaar marketplace");
export const dynamic = "force-dynamic";

interface MarketPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function href(params: Record<string, string | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/market?${s}` : "/market";
}

function Item({ item, lang, city }: { item: MarketItem; lang: Lang; city: string }) {
  const t = MARKET_TEXT[lang];
  const name = lang === "ur" ? (item.title_ur ?? item.title_en) : item.title_en;
  const off = percentOff(item.price_minor, item.compare_at_minor);
  return (
    <li>
      <Link
        className="rx-mkt__item"
        href={`/market/${item.id}?${new URLSearchParams({ city, ...(lang === "en" ? { lang } : {}) }).toString()}`}
      >
        <p className="rx-mkt__name" dir="auto">
          {name}
        </p>
        <p className="rx-mkt__price">
          <span className="rx-ltr">{rs(item.price_minor)}</span>{" "}
          {item.compare_at_minor ? (
            <span className="rx-mkt__was rx-ltr">{rs(item.compare_at_minor)}</span>
          ) : null}
        </p>
        {off ? <span className="rx-chip">{t.off(off)}</span> : null}
        <p className="rx-mkt__meta">
          {item.same_city
            ? t.sameCity
            : t.from(item.area ? `${item.area}, ${item.from_city}` : item.from_city)}
        </p>
        {item.stock === "low" ? <p className="rx-mkt__meta">{t.low}</p> : null}
      </Link>
    </li>
  );
}

/** Public marketplace browse (T-561): pick a city, filter by category, search by name. */
export default async function MarketPage({ searchParams }: MarketPageProps) {
  const params = await searchParams;
  const lang = langOf(params.lang);
  const t = MARKET_TEXT[lang];
  const cities = await marketCities();
  const asked = one(params.city);
  const city =
    cities && cities.some((c) => c.id === asked)
      ? asked
      : (cities?.find((c) => c.name === "Islamabad")?.id ?? cities?.[0]?.id ?? "");
  const category = one(params.cat) || null;
  const q = one(params.q).trim() || null;
  const data = city && isUuid(city) ? await marketBrowse(city, category, q) : null;
  const base = { city, q, lang: lang === "en" ? "en" : null };

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32, maxWidth: 960 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ textAlign: "end", margin: 0 }}>
          <Link
            className="rx-langswitch"
            lang={lang === "ur" ? "en" : "ur"}
            href={href({ ...base, cat: category, lang: lang === "ur" ? "en" : null })}
          >
            {t.switchTo}
          </Link>
        </p>
        <h1 className="rx-h2">{t.title}</h1>
        <p className="rx-lead">{t.lead}</p>
        <p>
          <Link
            className="rx-btn rx-btn--secondary"
            href={`/market/cart?${new URLSearchParams({ ...(city ? { city } : {}), ...(lang === "en" ? { lang: "en" } : {}) }).toString()}`}
          >
            {CART_TEXT[lang].cart}
          </Link>
        </p>

        {!cities || (city && !data) ? <Banner tone="warning">{t.down}</Banner> : null}

        <form className="rx-mkt__filters" method="get" action="/market">
          {lang === "en" ? <input type="hidden" name="lang" value="en" /> : null}
          {category ? <input type="hidden" name="cat" value={category} /> : null}
          <label className="rx-field">
            <span className="rx-field__label">{t.city}</span>
            <select className="rx-input" name="city" defaultValue={city}>
              {(cities ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.search}</span>
            <input
              className="rx-input"
              type="search"
              name="q"
              defaultValue={q ?? ""}
              maxLength={60}
              placeholder={t.searchPlaceholder}
              dir="auto"
            />
          </label>
          <button className="rx-btn rx-btn--primary" type="submit">
            {t.go}
          </button>
        </form>

        {data ? (
          <>
            <ul className="rx-mkt__cats">
              <li>
                <Link
                  className="rx-mkt__cat"
                  href={href({ ...base, cat: null })}
                  aria-current={category ? undefined : "page"}
                >
                  {t.all}
                </Link>
              </li>
              {data.categories.map((c) => (
                <li key={c.slug}>
                  <Link
                    className="rx-mkt__cat"
                    href={href({ ...base, cat: c.slug })}
                    aria-current={category === c.slug ? "page" : undefined}
                  >
                    {lang === "ur" ? c.name_ur : c.name_en}
                  </Link>
                </li>
              ))}
            </ul>
            {data.items.length === 0 ? (
              <p className="rx-muted">{t.empty}</p>
            ) : (
              <ul className="rx-mkt__grid">
                {data.items.map((item) => (
                  <Item key={item.id} item={item} lang={lang} city={city} />
                ))}
              </ul>
            )}
          </>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
