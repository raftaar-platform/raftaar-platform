import { shopShareText } from "@raftaar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ShopProfileForm } from "../../../components/market/ShopProfileForm";
import { Banner } from "../../../components/ui/Feedback";
import { parseMyShopMarket, shopPhotoUrls } from "../../../lib/market/local-shop";
import { SHOP_TEXT, shopError } from "../../../lib/market/shop-text";
import { supabaseServer } from "../../../lib/supabase/server";
import "../local-shop.css";

export const metadata: Metadata = { title: "My shop online", robots: { index: false } };
export const dynamic = "force-dynamic";

const SITE = "https://raftaarexpress.pk";

/** T-568: the shopkeeper's public shop profile (photo, area, hours, call/WhatsApp). Urdu first. */
export default async function MyShopProfile({
  searchParams,
}: {
  readonly searchParams: Promise<{ lang?: string; error?: string; msg?: string }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = SHOP_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/dukaan/shop&lang=${lang}`);
  const { data } = await supabase.rpc("my_shop_market");
  const m = parseMyShopMarket(data);
  const p = m?.profile ?? null;
  const urls = await shopPhotoUrls(supabase, p?.photo_path ? [p.photo_path] : []);
  const photoUrl = p?.photo_path ? urls.get(p.photo_path) : undefined;
  const err = shopError(sp.error);
  const other = lang === "ur" ? "en" : "ur";
  const shopUrl = m ? `${SITE}/shop/${m.shop.id}` : null;
  const shareAny =
    m && p?.status === "live" && shopUrl
      ? `https://wa.me/?text=${encodeURIComponent(shopShareText(lang, m.shop.name, shopUrl))}`
      : null;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-localshop"
        style={{ paddingTop: 24, maxWidth: 720 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p>
          <Link href={`/dukaan?lang=${lang}`}>{t.back}</Link>
        </p>
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.shopTitle}
          </h1>
          <Link className="rx-langswitch" lang={other} href={`/dukaan/shop?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p className="rx-muted">{t.shopIntro}</p>
        {sp.msg ? <Banner tone="success">{sp.msg === "sent" ? t.sent : t.saved}</Banner> : null}
        {err ? <Banner tone="warning">{t.errors[err]}</Banner> : null}
        {p ? (
          <p className="rx-localshop__status">
            <span className={`rx-localshop__chip rx-localshop__chip--${p.status}`}>
              {t.status[p.status]}
            </span>
            {p.status === "rejected" && p.reject_reason ? (
              <span>
                {t.reason}: {p.reject_reason}
              </span>
            ) : null}
          </p>
        ) : null}
        {p?.status === "live" && shopUrl ? (
          <div className="rx-card rx-localshop__share">
            <strong>{t.shareTitle}</strong>
            <div className="rx-shopphotos__pick">
              <a
                className="rx-btn rx-btn--primary"
                href={shareAny ?? "#"}
                target="_blank"
                rel="noreferrer"
              >
                {t.share}
              </a>
              <Link className="rx-btn rx-btn--secondary" href={`/shop/${m?.shop.id}?lang=${lang}`}>
                {t.view}
              </Link>
            </div>
          </div>
        ) : null}
        <ShopProfileForm
          lang={lang}
          v={{
            name: m?.shop.name ?? "",
            city: m?.shop.city ?? "",
            phone: m?.shop.phone ? `0${m.shop.phone.slice(3)}` : "",
            area: p?.area ?? "",
            hours: p?.hours ?? "",
            about: p?.about ?? "",
            lat: p?.lat ?? null,
            lng: p?.lng ?? null,
            showPhone: p?.show_phone ?? true,
            photo: p?.photo_path && photoUrl ? { path: p.photo_path, url: photoUrl } : null,
          }}
        />
        {m ? (
          <p style={{ marginTop: 16 }}>
            <Link
              className="rx-btn rx-btn--secondary rx-btn--lg"
              href={`/dukaan/products?lang=${lang}`}
            >
              {t.goProducts} →
            </Link>
          </p>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
