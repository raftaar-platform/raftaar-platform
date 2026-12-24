import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { SellerDashboard } from "../../../components/seller/SellerDashboard";
import { EMPTY_DASHBOARD, SAMPLE_DASHBOARD } from "../../../lib/seller/seller-dashboard";

export const metadata: Metadata = { title: "Seller dashboard (sample)", robots: { index: false } };

interface Props {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly empty?: string | string[];
  }>;
}

/** Design gallery: the seller dashboard with obviously fake sample data, or the empty state. */
export default async function SellerSample({ searchParams }: Props) {
  const sp = await searchParams;
  const lang = sp.lang === "ur" ? "ur" : "en";
  const empty = sp.empty === "1";
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <SellerDashboard
          data={empty ? { ...EMPTY_DASHBOARD, shopName: "Sample Shop" } : SAMPLE_DASHBOARD}
          lang={lang}
          isSeller
          sample
          langHref={`/design/seller?lang=${lang === "ur" ? "en" : "ur"}${empty ? "&empty=1" : ""}`}
        />
      </main>
      <SiteFooter />
    </>
  );
}
