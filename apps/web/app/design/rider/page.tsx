import type { Metadata } from "next";
import { RiderRun } from "../../../components/rider/RiderRun";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { parseRun } from "../../../lib/rider/rider";
import { RIDER_TEXT } from "../../../lib/rider/rider-text";

export const metadata: Metadata = { title: "Rider (sample)", robots: { index: false } };

/** Obviously fake run: layout only; actions need a rider session. */
const RUN = parseRun([
  {
    awb: "REPK4829135708",
    parcel: "00000000-0000-4000-8000-000000000001",
    name: "Ahmed",
    phone: "+923001234567",
    address: "House 1, Street 7, F-7/3",
    city: "Islamabad",
    cod_minor: 350000,
    attempt: 1,
    has_email: true,
  },
  {
    awb: "REPK7310264952",
    parcel: "00000000-0000-4000-8000-000000000002",
    name: "ثنا",
    phone: "+923111234567",
    address: "فلیٹ 3، بلیو ایریا",
    city: "Islamabad",
    cod_minor: 0,
    attempt: 2,
    has_email: false,
    hub_call_ok: true,
  },
]);

export default async function RiderSample({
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
        className="rx-container rx-section rx-run"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <h1 className="rx-h2">{RIDER_TEXT[lang].title}</h1>
        <RiderRun lang={lang} run={RUN} riderName="Ahmed" />
      </main>
      <SiteFooter />
    </>
  );
}
