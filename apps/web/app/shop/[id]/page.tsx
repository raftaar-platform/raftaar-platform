import { pkWhatsAppNumber } from "@raftaar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { type PublicShop, shopPhotoUrls } from "../../../lib/market/local-shop";
import { SHOP_TEXT } from "../../../lib/market/shop-text";
import { rs, UUID } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import "../../dukaan/local-shop.css";

export const dynamic = "force-dynamic";

async function loadShop(id: string): Promise<PublicShop | null> {
  if (!UUID.test(id)) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("market_shop_public", { p_shop: id });
  return (data as PublicShop | null) ?? null;
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const shop = await loadShop((await params).id);
  if (!shop) return { title: "Shop", robots: { index: false } };
  const where = [shop.area, shop.city].filter(Boolean).join(", ");
  return {
    title: `${shop.name}${where ? ` · ${where}` : ""}`,
    description:
      shop.about ?? `${shop.name} on the Raftaar marketplace${where ? `, ${where}` : ""}.`,
  };
}

/** T-568: a checked local shop with its live products, call and WhatsApp. Urdu first. */
export default async function PublicShopPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<{ lang?: string }>;
}) {
  const { id } = await params;
  const lang = (await searchParams).lang === "en" ? "en" : "ur";
  const t = SHOP_TEXT[lang];
  const shop = await loadShop(id);
  if (!shop) notFound();
  const supabase = await supabaseServer();
  const urls = await shopPhotoUrls(supabase, [
    ...(shop.photo ? [shop.photo] : []),
    ...shop.products.flatMap((p) => p.photos.slice(0, 1)),
  ]);
  const wa = shop.phone ? pkWhatsAppNumber(shop.phone) : null;
  const other = lang === "ur" ? "en" : "ur";
  const cover = shop.photo ? urls.get(shop.photo) : undefined;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-localshop"
        style={{ paddingTop: 24, maxWidth: 960 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }} dir="auto">
            {shop.name}
          </h1>
          <Link className="rx-langswitch" lang={other} href={`/shop/${shop.id}?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <div className="rx-localshop__hero">
          {cover ? <img className="rx-localshop__cover" src={cover} alt={shop.name} /> : null}
          <div className="rx-localshop__info">
            {shop.area || shop.city ? (
              <p dir="auto">📍 {[shop.area, shop.city].filter(Boolean).join("، ")}</p>
            ) : null}
            {shop.hours ? (
              <p dir="auto">
                🕘 {t.open}: {shop.hours}
              </p>
            ) : null}
            {shop.about ? <p dir="auto">{shop.about}</p> : null}
            <div className="rx-shopphotos__pick">
              {shop.phone ? (
                <a className="rx-btn rx-btn--primary" href={`tel:${shop.phone}`}>
                  📞 {t.call}
                </a>
              ) : null}
              {wa ? (
                <a
                  className="rx-btn rx-btn--secondary"
                  href={`https://wa.me/${wa}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  💬 {t.whatsapp}
                </a>
              ) : null}
              {shop.lat !== null && shop.lng !== null ? (
                <a
                  className="rx-btn rx-btn--secondary"
                  href={`https://www.google.com/maps/search/?api=1&query=${shop.lat},${shop.lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  🗺️ {t.map}
                </a>
              ) : null}
            </div>
          </div>
        </div>
        <h2 className="rx-h3">{t.products}</h2>
        {shop.products.length === 0 ? <p className="rx-muted">{t.noProducts}</p> : null}
        <ul className="rx-localshop__grid">
          {shop.products.map((p) => {
            const img = p.photos[0] ? urls.get(p.photos[0]) : undefined;
            const ask = wa
              ? `https://wa.me/${wa}?text=${encodeURIComponent(t.whatsappAsk(shop.name, p.title))}`
              : null;
            return (
              <li key={p.id} className="rx-card rx-localshop__tile">
                {img ? (
                  <img src={img} alt={p.title} loading="lazy" />
                ) : (
                  <span className="rx-localshop__noimg" />
                )}
                <strong dir="auto">{p.title}</strong>
                <span className="rx-ltr">{rs(p.price_minor)}</span>
                {!p.stock_available ? (
                  <span className="rx-localshop__chip">{t.outOfStock}</span>
                ) : null}
                {p.details ? <small dir="auto">{p.details}</small> : null}
                {ask && p.stock_available ? (
                  <a
                    className="rx-btn rx-btn--secondary"
                    href={ask}
                    target="_blank"
                    rel="noreferrer"
                  >
                    💬 {t.whatsapp}
                  </a>
                ) : null}
              </li>
            );
          })}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
