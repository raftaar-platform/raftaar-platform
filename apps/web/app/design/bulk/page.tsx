import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { BulkBooking } from "../../../components/seller/BulkBooking";
import { SellerNav } from "../../../components/seller/SellerNav";
import { checkCsv } from "../../../lib/booking/bulk-booking";
import { BULK_TEXT } from "../../../lib/booking/bulk-text";

export const metadata: Metadata = { title: "Bulk booking (sample)", robots: { index: false } };

/** Obviously fake ids and buyers: the gallery shows the layout only and cannot book. */
const CITIES = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Islamabad" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Rawalpindi" },
];
const SAMPLE_CSV =
  "name,phone,address,city,weight_kg,cod_rs\n" +
  'Ahmed,03001234567,"House 1, Street 2, Saddar",Rawalpindi,0.8,3500\n' +
  'Sana,03111234567,"Flat 3, Blue Area",Islamabad,0.4,\n' +
  "Bilal,12345,Shop 4,Karachi,1,1500\n" +
  'Hina,03221234567,"House 9, F-7",Islamabad,2,25000\n';

/** Design gallery: bulk booking preview (T-055) in English or Urdu. */
export default async function BulkSample({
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
          <SellerNav lang={lang} active="book" />
          <div className="rx-dash__main">
            <h1 className="rx-h2" style={{ marginTop: 0 }}>
              {BULK_TEXT[lang].title}
            </h1>
            <p className="rx-lead">{BULK_TEXT[lang].lead}</p>
            <BulkBooking lang={lang} sample={checkCsv(SAMPLE_CSV, CITIES, 1_000_000)} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
