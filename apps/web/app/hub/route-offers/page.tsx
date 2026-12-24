import type { Metadata } from "next";
import Link from "next/link";
import { RouteOfferDesk } from "../../../components/carrier/RouteOfferDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { type HubOffer, OFFER_TEXT } from "../../../lib/carrier/route-offers";
import { openHubPage } from "../../../lib/hub/hub-page";

export const metadata: Metadata = { title: "Route offers", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Community carrier route offers for a hub (T-300 slice 2): post, hand over, receive. */
export default async function RouteOffersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = OFFER_TEXT[lang];
  const { supabase, chosen } = await openHubPage("/hub/route-offers", sp.node);
  const [{ data: nodes }, { data: offers }] = await Promise.all([
    supabase
      .from("nodes")
      .select("id, code")
      .in("type", ["city_hub", "gateway"])
      .neq("id", chosen.id)
      .order("code"),
    supabase.rpc("hub_route_offers", { p_node: chosen.id }),
  ]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 32 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <div className="rx-book__head">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.hubTitle}: <span className="rx-ltr">{chosen.code}</span>
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub/route-offers?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
        </p>
        <p className="rx-muted">{t.hubIntro}</p>
        <RouteOfferDesk
          key={chosen.id}
          lang={lang}
          node={chosen.id}
          today={today}
          destinations={((nodes ?? []) as { id: string; code: string }[]).map((n) => ({
            id: n.id,
            label: n.code,
          }))}
          offers={(offers ?? []) as HubOffer[]}
        />
      </main>
      <SiteFooter />
    </>
  );
}
