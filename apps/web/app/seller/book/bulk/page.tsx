import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../../components/SiteChrome";
import { BookingClosed } from "../../../../components/seller/BookingClosed";
import { BulkBooking } from "../../../../components/seller/BulkBooking";
import { SellerNav } from "../../../../components/seller/SellerNav";
import { gateFor, loadBookingContext } from "../../../../lib/booking/booking-context";
import { BOOKING_TEXT } from "../../../../lib/booking/booking-text";
import { BULK_TEXT } from "../../../../lib/booking/bulk-text";
import { supabaseServer } from "../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Book many parcels", robots: { index: false } };

export default async function BulkPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = BULK_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const gate = gateFor(await loadBookingContext(supabase));
  if (gate === "no_seller") redirect(`/seller/onboarding?lang=${lang}`);
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="book" />
          <div className="rx-dash__main">
            <div className="rx-book__head">
              <h1 className="rx-h2" style={{ margin: 0 }}>
                {t.title}
              </h1>
              <Link className="rx-langswitch" lang={other} href={`/seller/book/bulk?lang=${other}`}>
                {BOOKING_TEXT[lang].switchTo}
              </Link>
            </div>
            <p className="rx-lead">{t.lead}</p>
            {gate === "open" ? (
              <BulkBooking lang={lang} />
            ) : (
              <BookingClosed gate={gate} lang={lang} />
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
