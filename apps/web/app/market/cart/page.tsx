import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { Checkout } from "../../../components/market/Checkout";
import { marketCities } from "../../../lib/market/browse";
import { MARKET_TEXT, langOf, one } from "../../../lib/market/browse-text";
import { CART_TEXT } from "../../../lib/market/cart-text";
import { isUuid } from "../../../lib/shared/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your cart — Raftaar marketplace",
  robots: { index: false },
};

/** T-562: cart and cash-on-delivery checkout. */
export default async function CartPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const lang = langOf(sp.lang);
  const t = CART_TEXT[lang];
  const mt = MARKET_TEXT[lang];
  const city = one(sp.city);
  const cities = await marketCities();
  const qs = (extra: Record<string, string>) =>
    new URLSearchParams({
      ...(isUuid(city) ? { city } : {}),
      ...(lang === "en" ? { lang: "en" } : {}),
      ...extra,
    }).toString();
  const other = lang === "ur" ? "en" : "ur";
  const switchHref = `/market/cart?${new URLSearchParams({
    ...(isUuid(city) ? { city } : {}),
    ...(other === "en" ? { lang: "en" } : {}),
  }).toString()}`;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32, maxWidth: 680 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between", gap: 12, margin: 0 }}>
          <Link href={`/market?${qs({})}`}>{mt.back}</Link>
          <Link className="rx-langswitch" lang={other} href={switchHref}>
            {mt.switchTo}
          </Link>
        </p>
        <h1 className="rx-h2">{t.cart}</h1>
        <p className="rx-muted">{t.cartLead}</p>
        {cities === null ? (
          <Banner tone="warning">{mt.down}</Banner>
        ) : (
          <Checkout
            lang={lang}
            cities={cities}
            initialCity={isUuid(city) && cities.some((c) => c.id === city) ? city : ""}
            browseHref={`/market?${qs({})}`}
          />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
