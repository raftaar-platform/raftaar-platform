import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { CodPayouts } from "../../../components/seller/CodPayouts";
import { SellerNav } from "../../../components/seller/SellerNav";
import { parseCodSummary } from "../../../lib/seller/cod-summary";
import { COD_TEXT } from "../../../lib/seller/cod-text";

export const metadata: Metadata = { title: "COD and payouts (sample)", robots: { index: false } };

/** Obviously fake numbers (the T-032 test example): the gallery shows the layout only. */
const SAMPLE = parseCodSummary({
  owed_minor: 220000,
  ready_minor: 0,
  in_payout_minor: 70000,
  paid_minor: 121400,
  payout_paused: false,
  parcels: [
    {
      awb: "REPK0000000026",
      state: "DELIVERED",
      cod_minor: 100000,
      net_minor: 70000,
      delivered_at: "2026-12-01T10:00:00Z",
      stage: "in_payout",
    },
    {
      awb: "REPK0000000018",
      state: "DELIVERED",
      cod_minor: 250000,
      net_minor: 192000,
      delivered_at: "2026-12-01T09:00:00Z",
      stage: "paid",
    },
    {
      awb: "REPK0000000034",
      state: "DELIVERED",
      cod_minor: 0,
      net_minor: -40600,
      delivered_at: "2026-12-01T09:00:00Z",
      stage: "paid",
    },
    {
      awb: "REPK0000000042",
      state: "RTO_DELIVERED",
      cod_minor: 150000,
      net_minor: -30000,
      delivered_at: null,
      stage: "paid",
    },
    {
      awb: "REPK0000000059",
      state: "DELIVERED",
      cod_minor: 180000,
      net_minor: 150000,
      delivered_at: "2026-12-02T08:00:00Z",
      stage: "waiting_cash",
    },
  ],
  payouts: [
    {
      id: "p2",
      amount_minor: 70000,
      status: "APPROVED",
      created_at: "2026-12-02T06:00:00Z",
      parcels: 1,
    },
    {
      id: "p1",
      amount_minor: 121400,
      status: "PAID",
      created_at: "2026-12-01T12:00:00Z",
      paid_at: "2026-12-01T18:00:00Z",
      bank_transaction_id: "TXN-SAMPLE-0001",
      parcels: 3,
    },
  ],
});

/** Design gallery: seller COD and payouts (T-109). */
export default async function PayoutsSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "ur" ? "ur" : "en";
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="payouts" />
          <div className="rx-dash__main">
            <h1 className="rx-h2" style={{ marginTop: 0 }}>
              {COD_TEXT[lang].title}
            </h1>
            <p className="rx-lead">{COD_TEXT[lang].lead}</p>
            <CodPayouts data={SAMPLE} lang={lang} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
