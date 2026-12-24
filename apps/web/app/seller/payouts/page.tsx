import type { Metadata } from "next";
import { SellerPayoutList } from "../../../components/seller/SellerPayoutList";
import { parseSellerPayouts } from "../../../lib/seller/payouts";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { CodPayouts } from "../../../components/seller/CodPayouts";
import { SellerNav } from "../../../components/seller/SellerNav";
import { BOOKING_TEXT } from "../../../lib/booking/booking-text";
import { parseCodSummary } from "../../../lib/seller/cod-summary";
import { COD_TEXT } from "../../../lib/seller/cod-text";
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
  const { data: rawPayouts } = await supabase.rpc("my_payouts");
  const payouts = parseSellerPayouts(rawPayouts);
  const slipUrls: Record<string, string> = {};
  await Promise.all(
    payouts
      .filter((p) => p.status === "PAID" && p.slipPath)
      .slice(0, 20)
      .map(async (p) => {
        const { data: signed } = await supabase.storage
          .from("payout-slips")
          .createSignedUrl(p.slipPath ?? "", 600);
        if (signed?.signedUrl) slipUrls[p.id] = signed.signedUrl;
      }),
  );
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
            <SellerPayoutList lang={lang} payouts={payouts} slipUrls={slipUrls} />
            <p style={{ marginTop: 16 }}>
              <Link href="/seller/tax-certificate">
                {lang === "ur" ? "ٹیکس کٹوتی کا سرٹیفکیٹ" : "Tax deduction certificate"}
              </Link>
              {" · "}
              <Link href="/seller/fulfilment">
                {lang === "ur" ? "ہب پر اسٹاک اور پیکنگ" : "Stock and packing at our hubs"}
              </Link>
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
