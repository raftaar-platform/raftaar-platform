import type { Metadata } from "next";
import { BuyerLink } from "../../../components/buyer/BuyerLink";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { parseView } from "../../../lib/public/buyer-link";
import { BUYER_TEXT } from "../../../lib/public/buyer-link-text";

export const metadata: Metadata = { title: "Buyer link (sample)", robots: { index: false } };

/** Obviously fake parcel: layout only; actions need a real link. */
const VIEW = parseView({
  awb: "REPK0000000018",
  shop: "Sample Shop",
  name: "Ahmed",
  address: "House 1, Street 7, F-7/3",
  city: "Islamabad",
  cod_minor: 350000,
  currency: "PKR",
  stage: "booked",
  confirmed: false,
  pin: false,
  landmark: null,
  can_change: true,
  can_cancel: true,
});

export default async function BuyerSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-buyer"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <h1 className="rx-h2">{BUYER_TEXT[lang].title}</h1>
        {VIEW ? (
          <BuyerLink lang={lang} token="sample-sample-sample-sample-0000" view={VIEW} />
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
