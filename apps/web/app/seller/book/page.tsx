import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { BookingForm } from "../../../components/seller/BookingForm";
import { SellerNav } from "../../../components/seller/SellerNav";
import { Banner } from "../../../components/ui/Feedback";
import { BOOKING_TEXT } from "../../../lib/booking-text";
import { whatsapp } from "../../../lib/contact";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Book a pickup", robots: { index: false } };

interface Context {
  seller: string | null;
  pickup_city?: string | null;
  can_book?: boolean;
  cod_limit_minor?: number | null;
  rates_active?: boolean;
}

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
  if (!user) redirect("/login");

  const [{ data: ctxData }, { data: cityData }] = await Promise.all([
    supabase.rpc("my_booking_context"),
    supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
  ]);
  const ctx = (ctxData ?? { seller: null }) as Context;
  if (!ctx.seller) redirect(`/seller/onboarding?lang=${lang}`);
  const cities = (cityData ?? []) as { id: string; name: string }[];
  const other = lang === "ur" ? "en" : "ur";

  let body;
  if (!ctx.can_book) {
    body = (
      <section className="rx-card">
        <Banner tone="info">{t.closedReview}</Banner>
        <Link
          href={`/seller/onboarding?lang=${lang}`}
          className="rx-btn rx-btn--secondary"
          style={{ marginTop: 16 }}
        >
          {t.finish}
        </Link>
      </section>
    );
  } else if (!ctx.rates_active) {
    body = (
      <section className="rx-card">
        <Banner tone="info">{t.closedRates}</Banner>
        <a
          href={whatsapp("Assalam-o-Alaikum, I want to book a pickup.")}
          target="_blank"
          rel="noopener noreferrer"
          className="rx-btn rx-btn--primary"
          style={{ marginTop: 16 }}
        >
          {t.whatsapp}
        </a>
      </section>
    );
  } else {
    body = (
      <BookingForm
        lang={lang}
        cities={cities}
        pickupCity={ctx.pickup_city ?? null}
        codLimitMinor={ctx.cod_limit_minor ?? 0}
        bookingKey={crypto.randomUUID()}
      />
    );
  }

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
            <p className="rx-lead">{t.lead}</p>
            {body}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
