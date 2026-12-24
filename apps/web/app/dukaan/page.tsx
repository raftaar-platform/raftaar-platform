import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DukaanApp } from "../../components/dukaan/DukaanApp";
import { ShopSetup } from "../../components/dukaan/ShopSetup";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { parseMyShop, parseShopBills } from "../../lib/dukaan/dukaan-events";
import { DUKAAN_TEXT } from "../../lib/dukaan/dukaan-text";
import { supabaseServer } from "../../lib/supabase/server";
import "./dukaan.css";

export const metadata: Metadata = { title: "Dukaan · Shop", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Dukaan OS (T-570, T-571, ADR 0045): a shop's own items, stock and bills, Urdu first, works offline. */
export default async function DukaanPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string; readonly error?: string }>;
}) {
  const { lang: q, error } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = DUKAAN_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/dukaan&lang=${lang}`);
  const { data } = await supabase.rpc("my_shop");
  const shop = parseMyShop(data);
  const bills = shop ? parseShopBills((await supabase.rpc("my_shop_bills")).data) : [];
  let sellerId: string | null = null;
  if (!shop) {
    const { data: ra } = await supabase
      .from("role_assignments")
      .select("seller_id")
      .eq("profile_id", user.id)
      .eq("role", "seller_owner")
      .is("revoked_at", null)
      .limit(1);
    sellerId = (ra?.[0] as { seller_id?: string } | undefined)?.seller_id ?? null;
  }
  const other = lang === "ur" ? "en" : "ur";
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-dukaan"
        style={{ paddingTop: 24, maxWidth: 720 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {shop ? shop.shop.name : t.title}
          </h1>
          <Link className="rx-langswitch" lang={other} href={`/dukaan?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p className="rx-muted">{t.intro}</p>
        <p className="rx-dukaan__online">
          <Link className="rx-btn rx-btn--secondary" href={`/dukaan/shop?lang=${lang}`}>
            🏪 {lang === "ur" ? "میری دکان آن لائن" : "My shop online"}
          </Link>
          {shop ? (
            <Link className="rx-btn rx-btn--secondary" href={`/dukaan/products?lang=${lang}`}>
              🛍️ {lang === "ur" ? "مارکیٹ پر سامان" : "Products on the marketplace"}
            </Link>
          ) : null}
        </p>
        {shop ? (
          <DukaanApp lang={lang} shop={shop} bills={bills} />
        ) : (
          <ShopSetup lang={lang} sellerId={sellerId} error={error ?? null} />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
