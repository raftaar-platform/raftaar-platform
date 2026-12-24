import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { BookingForm } from "../../../components/seller/BookingForm";
import { SellerNav } from "../../../components/seller/SellerNav";
import { BOOKING_TEXT } from "../../../lib/booking/booking-text";

export const metadata: Metadata = { title: "Booking form (sample)", robots: { index: false } };

/** Obviously fake ids: the gallery shows the layout only and cannot book. */
const SAMPLE_CITIES = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Islamabad" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Rawalpindi" },
  { id: "00000000-0000-4000-8000-000000000003", name: "Lahore" },
];

/** Design gallery: the seller booking form (T-054) in English or Urdu. */
export default async function BookingSample({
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
              {BOOKING_TEXT[lang].title}
            </h1>
            <p className="rx-lead">{BOOKING_TEXT[lang].lead}</p>
            <BookingForm
              lang={lang}
              cities={SAMPLE_CITIES}
              pickupCity={SAMPLE_CITIES[0]?.id ?? null}
              codLimitMinor={1_000_000}
              bookingKey="sample-booking-key"
            />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
