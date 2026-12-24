import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { BookingClosed } from "../../../components/seller/BookingClosed";
import { BookingForm } from "../../../components/seller/BookingForm";
import { SellerNav } from "../../../components/seller/SellerNav";
import { gateFor, loadBookingContext } from "../../../lib/booking/booking-context";
import { loadLastParcelDefaults } from "../../../lib/booking/last-parcel";
import { BOOKING_TEXT } from "../../../lib/booking/booking-text";
import { BULK_TEXT } from "../../../lib/booking/bulk-text";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Book a pickup", robots: { index: false } };

export default async function BookPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const { lang: q } = await searchParams;
  const lang = q === "en" ? "en" : "ur";
  const t = BOOKING_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/seller/book&lang=${lang}`);

  const [ctx, { data: cityData }] = await Promise.all([
    loadBookingContext(supabase),
    supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
  ]);
  const gate = gateFor(ctx);
  if (gate === "no_seller") redirect(`/seller/onboarding?lang=${lang}`);
  const cities = (cityData ?? []) as { id: string; name: string }[];
  const last = ctx.seller ? await loadLastParcelDefaults(supabase, ctx.seller) : null;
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
              <Link className="rx-langswitch" lang={other} href={`/seller/book?lang=${other}`}>
                {t.switchTo}
              </Link>
            </div>
            <p className="rx-lead">
              {t.lead} <Link href={`/seller/book/bulk?lang=${lang}`}>{BULK_TEXT[lang].title}</Link>
            </p>
            {gate === "open" ? (
              <BookingForm
                lang={lang}
                cities={cities}
                last={last}
                pickupCity={ctx.pickupCity}
                codLimitMinor={ctx.codLimitMinor}
                bookingKey={crypto.randomUUID()}
              />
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
