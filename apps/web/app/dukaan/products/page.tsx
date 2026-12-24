import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import {
  type ProductFormValues,
  ShopProductForm,
} from "../../../components/market/ShopProductForm";
import { Banner } from "../../../components/ui/Feedback";
import { parseMyShopMarket, shopPhotoUrls } from "../../../lib/market/local-shop";
import { SHOP_TEXT, shopError } from "../../../lib/market/shop-text";
import { rs } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { shopProductAction } from "../market-actions";
import "../local-shop.css";

export const metadata: Metadata = { title: "My products", robots: { index: false } };
export const dynamic = "force-dynamic";

/** T-568: a shop's products — add with photo, name and price; stock toggle; status from admins. */
export default async function MyShopProducts({
  searchParams,
}: {
  readonly searchParams: Promise<{
    lang?: string;
    error?: string;
    msg?: string;
    add?: string;
    edit?: string;
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = SHOP_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/dukaan/products&lang=${lang}`);
  const { data } = await supabase.rpc("my_shop_market");
  const m = parseMyShopMarket(data);
  if (!m) redirect(`/dukaan/shop?lang=${lang}&error=no_shop`);
  const { data: cats } = await supabase
    .from("market_categories")
    .select("id, name_en, name_ur")
    .order("sort");
  const categories = ((cats ?? []) as { id: string; name_en: string; name_ur: string }[]).map(
    (c) => ({ id: c.id, name: lang === "ur" ? c.name_ur : c.name_en }),
  );
  const urls = await shopPhotoUrls(
    supabase,
    m.listings.flatMap((l) => l.photos),
  );
  const editing = sp.edit ? m.listings.find((l) => l.id === sp.edit) : undefined;
  const showForm = Boolean(sp.add) || Boolean(editing);
  const err = shopError(sp.error);
  const other = lang === "ur" ? "en" : "ur";
  const blank: ProductFormValues = {
    id: null,
    title: "",
    price: "",
    details: "",
    categoryId: null,
    inStock: true,
    itemId: null,
    photos: [],
  };
  const formValues: ProductFormValues = editing
    ? {
        id: editing.id,
        title: editing.title,
        price: String(editing.price_minor / 100),
        details: editing.details ?? "",
        categoryId: editing.category_id,
        inStock: editing.stock_available,
        itemId: editing.shop_item_id,
        photos: editing.photos.flatMap((p) => {
          const url = urls.get(p);
          return url ? [{ path: p, url }] : [];
        }),
      }
    : blank;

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
          <Link href={`/dukaan/shop?lang=${lang}`}>← {t.goShop}</Link>
        </p>
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.productsTitle}
          </h1>
          <Link className="rx-langswitch" lang={other} href={`/dukaan/products?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p className="rx-muted">{t.productsIntro}</p>
        {sp.msg ? <Banner tone="success">{sp.msg === "sent" ? t.sent : t.saved}</Banner> : null}
        {err ? <Banner tone="warning">{t.errors[err]}</Banner> : null}
        {showForm ? (
          <>
            <ShopProductForm lang={lang} v={formValues} categories={categories} items={m.items} />
            <p>
              <Link href={`/dukaan/products?lang=${lang}`}>{t.cancel}</Link>
            </p>
          </>
        ) : (
          <p>
            <Link
              className="rx-btn rx-btn--primary rx-btn--lg"
              href={`/dukaan/products?lang=${lang}&add=1`}
            >
              + {t.addProduct}
            </Link>
          </p>
        )}
        {m.listings.length === 0 && !showForm ? <p className="rx-muted">{t.empty}</p> : null}
        <ul className="rx-localshop__products">
          {m.listings.map((l) => {
            const img = l.photos[0] ? urls.get(l.photos[0]) : undefined;
            return (
              <li key={l.id} className="rx-card rx-localshop__product">
                {img ? (
                  <img src={img} alt="" width={88} height={88} />
                ) : (
                  <span className="rx-localshop__noimg" />
                )}
                <div className="rx-localshop__pbody">
                  <strong dir="auto">{l.title}</strong>
                  <span className="rx-ltr">{rs(l.price_minor)}</span>
                  <span className={`rx-localshop__chip rx-localshop__chip--${l.status}`}>
                    {t.status[l.status]}
                  </span>
                  {!l.stock_available ? (
                    <span className="rx-localshop__chip">{t.outOfStock}</span>
                  ) : null}
                  {l.status === "rejected" && l.reject_reason ? (
                    <small>
                      {t.reason}: {l.reject_reason}
                    </small>
                  ) : null}
                  <div className="rx-localshop__actions">
                    <Link
                      className="rx-btn rx-btn--secondary"
                      href={`/dukaan/products?lang=${lang}&edit=${l.id}`}
                    >
                      {t.edit}
                    </Link>
                    <form action={shopProductAction}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="listing" value={l.id} />
                      <button
                        className="rx-btn rx-btn--secondary"
                        name="act"
                        value={l.stock_available ? "out" : "in"}
                        type="submit"
                      >
                        {l.stock_available ? t.markOut : t.markIn}
                      </button>
                    </form>
                    {l.status === "draft" || l.status === "rejected" ? (
                      <form action={shopProductAction}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="listing" value={l.id} />
                        <button
                          className="rx-btn rx-btn--primary"
                          name="act"
                          value="submit"
                          type="submit"
                        >
                          {t.submit}
                        </button>
                      </form>
                    ) : null}
                    <form action={shopProductAction}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="listing" value={l.id} />
                      <button
                        className="rx-btn rx-btn--ghost"
                        name="act"
                        value="remove"
                        type="submit"
                      >
                        {t.remove}
                      </button>
                    </form>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
