import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { EditParcel } from "../../../components/seller/EditParcel";
import { parseHistory } from "../../../lib/booking/edit-parcel";

export const metadata: Metadata = { title: "Edit parcel (sample)", robots: { index: false } };

const ISB = "00000000-0000-4000-8000-000000000001";
const RWP = "00000000-0000-4000-8000-000000000002";
const CITIES = [
  { id: ISB, name: "Islamabad" },
  { id: RWP, name: "Rawalpindi" },
];
const base = {
  name: "Ahmed",
  phone: "+923001234567",
  email: null,
  address: "House 1, Street 7, F-7/3",
  city: ISB,
  weight_g: 800,
  cod_minor: 350000,
  declared_minor: 0,
  total_minor: 18500,
};

/** Obviously fake parcel with one earlier version: layout only. */
const HISTORY = parseHistory({
  awb: "REPK4829135708",
  state: "BOOKED",
  version: 2,
  editable: true,
  cancellable: true,
  current: base,
  versions: [
    {
      no: 1,
      saved_at: "2026-12-02T09:30:00Z",
      details: { ...base, address: "House 9, Satellite Town", city: RWP, total_minor: 26500 },
    },
  ],
});

export default async function EditSample({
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
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <h1 className="rx-h2">
          <span dir="ltr">REPK4829135708</span>
        </h1>
        {HISTORY ? <EditParcel lang={lang} history={HISTORY} cities={CITIES} /> : null}
      </main>
      <SiteFooter />
    </>
  );
}
