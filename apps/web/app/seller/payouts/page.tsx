import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { CodPayouts } from "../../../components/seller/CodPayouts";
import { SellerNav } from "../../../components/seller/SellerNav";
import { BOOKING_TEXT } from "../../../lib/booking-text";
import { parseCodSummary } from "../../../lib/cod-summary";
import { COD_TEXT } from "../../../lib/cod-text";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "COD and payouts", robots: { index: false } };

/** Seller COD money (T-109). Read-only; the numbers come from the same rules that make payouts. */
export default async function PayoutsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = COD_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.rpc("my_cod_summary");
  if (error) redirect(`/seller/onboarding?lang=${lang}`);
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="payouts" />
          <div className="rx-dash__main">
            <div className="rx-book__head">
              <h1 className="rx-h2" style={{ margin: 0 }}>
                {t.title}
              </h1>
              <Link className="rx-langswitch" lang={other} href={`/seller/payouts?lang=${other}`}>
                {BOOKING_TEXT[lang].switchTo}
              </Link>
            </div>
            <p className="rx-lead">{t.lead}</p>
            <CodPayouts data={parseCodSummary(data)} lang={lang} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
