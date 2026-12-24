import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { parseBookings } from "../../../lib/public/customer-pickup";
import { SEND_TEXT } from "../../../lib/public/customer-pickup-text";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "My bookings", robots: { index: false } };

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;

/** The customer's own home-pickup bookings (T-122). */
export default async function MyBookingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly lang?: string | string[];
    readonly booked?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = SEND_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/send?lang=${lang}`);
  const { data } = await supabase.rpc("my_customer_bookings");
  const rows = parseBookings(data);
  const booked = typeof sp.booked === "string" ? sp.booked : null;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 720 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        {booked ? (
          <Banner tone="success">
            <strong>{t.booked}</strong> ·{" "}
            <span className="rx-ltr" dir="ltr">
              {booked}
            </span>
            <br />
            {t.bookedLead}
          </Banner>
        ) : null}
        <h1 className="rx-h2">{t.myBookings}</h1>
        {rows.length === 0 ? <p>{t.none}</p> : null}
        {rows.map((b) => (
          <section key={b.awb} className="rx-card" style={{ marginTop: 12 }}>
            <dl className="rx-buyer__facts" style={{ margin: 0 }}>
              <dt>{t.tracking}</dt>
              <dd className="rx-ltr" dir="ltr">
                {b.awb}
              </dd>
              <dt>{t.to}</dt>
              <dd>
                {b.receiverName} · {b.receiverCity}
              </dd>
              <dt>{t.pickup}</dt>
              <dd>
                <span className="rx-ltr" dir="ltr">
                  {b.pickupDate ?? "—"}
                </span>
                {b.slot && b.slot in t.slots ? ` · ${t.slots[b.slot as keyof typeof t.slots]}` : ""}
              </dd>
              <dt>{t.fee}</dt>
              <dd>
                <span className="rx-ltr" dir="ltr">
                  {rs(b.totalMinor)}
                </span>{" "}
                · {b.paid ? t.paid : t.unpaid}
              </dd>
            </dl>
            <p style={{ marginBottom: 0 }}>
              <Link href={`/track?awb=${b.awb}`}>{t.track}</Link>
            </p>
          </section>
        ))}
        <p style={{ marginTop: 16 }}>
          <Link className="rx-btn rx-btn--primary" href={`/send?lang=${lang}`}>
            {t.another}
          </Link>
        </p>
        <p className="rx-field__hint">{t.help}</p>
      </main>
      <SiteFooter />
    </>
  );
}
