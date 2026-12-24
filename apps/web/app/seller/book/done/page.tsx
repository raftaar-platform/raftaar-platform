import type { Metadata } from "next";
import { isValidAwb } from "@raftaar/domain";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../../components/SiteChrome";
import { SellerNav } from "../../../../components/seller/SellerNav";
import { BOOKING_TEXT } from "../../../../lib/booking/booking-text";

import { supabaseServer } from "../../../../lib/supabase/server";
import { rs } from "../../../../lib/shared/format";

export const metadata: Metadata = { title: "Booked", robots: { index: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
const amount = (v: string) => (/^\d{1,12}$/.test(v) ? Number(v) : 0);

/** Confirmation after booking. The tracking number is public; nothing personal is in the URL. */
export default async function BookedPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const awb = one(sp.awb);
  if (!isValidAwb(awb)) redirect(`/seller/book?lang=${lang}`);
  const t = BOOKING_TEXT[lang].done;
  // T-168: seller pages are for signed-in sellers only.
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="book" />
          <div className="rx-dash__main">
            <section className="rx-card rx-booked">
              <h1 className="rx-h2" style={{ marginTop: 0 }}>
                {t.title}
              </h1>
              <p className="rx-lead">{t.lead}</p>
              <p className="rx-booked__label">{t.awb}</p>
              <p className="rx-booked__awb rx-ltr">{awb}</p>
              <dl className="rx-book__lines">
                <dt>{t.total}</dt>
                <dd className="rx-ltr">{rs(amount(one(sp.total)))}</dd>
                <dt>{t.cod}</dt>
                <dd className="rx-ltr">{rs(amount(one(sp.cod)))}</dd>
              </dl>
              <div className="rx-booked__actions">
                <Link
                  href={`/seller/labels?awb=${awb}&lang=${lang}`}
                  className="rx-btn rx-btn--primary"
                >
                  {t.label}
                </Link>
                <Link href={`/track?awb=${awb}&lang=${lang}`} className="rx-btn rx-btn--secondary">
                  {t.track}
                </Link>
                <Link href={`/seller/book?lang=${lang}`} className="rx-btn rx-btn--secondary">
                  {t.another}
                </Link>
                <Link href={`/seller?lang=${lang}`} className="rx-btn rx-btn--secondary">
                  {t.dashboard}
                </Link>
              </div>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
