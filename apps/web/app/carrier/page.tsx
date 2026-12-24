import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CarrierOffers } from "../../components/carrier/CarrierOffers";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { type CarrierOffer, OFFER_TEXT } from "../../lib/carrier/route-offers";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = { title: "My trips", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Community carrier: open route offers on my route and my trips (T-300 slice 2). */
export default async function CarrierPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const t = OFFER_TEXT[lang];
  const other = lang === "ur" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/carrier");
  const { data, error } = await supabase.rpc("carrier_route_offers_for_me");
  const view = (data ?? null) as { open: CarrierOffer[]; mine: CarrierOffer[] } | null;

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24, maxWidth: 720 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.carrierTitle}
          </h1>
          <Link className="rx-langswitch" lang={other} href={`/carrier?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        {error || !view ? (
          <>
            <Banner tone="info">{t.notCarrier}</Banner>
            <p>
              <Link href={`/apply/carrier?lang=${lang}`}>{t.apply}</Link>
            </p>
          </>
        ) : (
          <>
            <p className="rx-muted">{t.carrierIntro}</p>
            <h2 className="rx-h3">{t.mine}</h2>
            {view.mine.length === 0 ? <p className="rx-muted">{t.none}</p> : null}
            {view.mine.map((o) => (
              <div key={o.id} className="rx-card" style={{ padding: 16, marginTop: 12 }}>
                <p style={{ margin: 0 }}>
                  <strong className="rx-ltr">{o.code}</strong> ·{" "}
                  {t.status[o.status ?? ""] ?? o.status} ·{" "}
                  <span className="rx-ltr">{o.travel_date}</span>
                  <br />
                  {t.pickFrom}: {o.origin_city} (<span className="rx-ltr">{o.origin_code}</span>)
                  {o.origin_address ? ` — ${o.origin_address}` : ""}
                  <br />
                  {t.dropAt}: {o.destination_city} (
                  <span className="rx-ltr">{o.destination_code}</span>)
                  {o.destination_address ? ` — ${o.destination_address}` : ""}
                  <br />
                  {(o.bags ?? []).length} {t.bagCount}:{" "}
                  <span className="rx-ltr">{(o.bags ?? []).join(", ")}</span>
                </p>
              </div>
            ))}
            <h2 className="rx-h3">{t.open}</h2>
            <CarrierOffers lang={lang} open={view.open} />
            <p className="rx-field__hint" style={{ marginTop: 16 }}>
              {t.payLater}
            </p>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
