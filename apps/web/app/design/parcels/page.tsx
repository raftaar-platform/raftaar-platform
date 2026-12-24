import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ParcelList } from "../../../components/seller/ParcelList";
import { SellerNav } from "../../../components/seller/SellerNav";
import { type ParcelRow, pickupDates } from "../../../lib/booking/parcels-list";
import { PARCELS_TEXT } from "../../../lib/booking/parcels-text";

export const metadata: Metadata = { title: "Parcels (sample)", robots: { index: false } };

/** Obviously fake parcels: the gallery shows the layout only and cannot request pickups. */
const ROWS: readonly ParcelRow[] = [
  {
    awb: "REPK0000000018",
    state: "BOOKED",
    receiverName: "Ahmed",
    city: "Rawalpindi",
    codMinor: 350_000,
    bookedAt: "",
    inPickup: false,
  },
  {
    awb: "REPK0000000026",
    state: "BOOKED",
    receiverName: "Sana",
    city: "Islamabad",
    codMinor: 0,
    bookedAt: "",
    inPickup: false,
  },
  {
    awb: "REPK0000000034",
    state: "BOOKED",
    receiverName: "Bilal",
    city: "Lahore",
    codMinor: 120_000,
    bookedAt: "",
    inPickup: true,
  },
  {
    awb: "REPK0000000042",
    state: "OUT_FOR_DELIVERY",
    receiverName: "Hina",
    city: "Islamabad",
    codMinor: 250_000,
    bookedAt: "",
    inPickup: false,
  },
  {
    awb: "REPK0000000059",
    state: "DELIVERED",
    receiverName: "Zara",
    city: "Rawalpindi",
    codMinor: 180_000,
    bookedAt: "",
    inPickup: false,
  },
];

/** Design gallery: seller parcel list with pickup requests (T-105). */
export default async function ParcelsSample({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "ur" ? "ur" : "en";
  const dates = pickupDates();
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="parcels" />
          <div className="rx-dash__main">
            <h1 className="rx-h2" style={{ marginTop: 0 }}>
              {PARCELS_TEXT[lang].title}
            </h1>
            <p className="rx-lead">{PARCELS_TEXT[lang].lead}</p>
            <ParcelList
              lang={lang}
              rows={ROWS}
              dates={dates}
              pickups={[
                {
                  id: "00000000-0000-4000-8000-000000000009",
                  ref: "RXP-000001",
                  date: dates[0] ?? "",
                  slot: "morning",
                  status: "REQUESTED",
                  count: 1,
                },
              ]}
            />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
