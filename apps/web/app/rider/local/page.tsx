import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RiderLocal } from "../../../components/rider/RiderLocal";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { type LocalOffer, parseLocalJob, RIDER_LOCAL_TEXT } from "../../../lib/public/local-jobs";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Shop deliveries", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

/** Rider: on-demand shop jobs (T-148, FL-29). Offers come only while the rider is online in /rider. */
export default async function RiderLocalPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.rpc("rider_local_feed");
  const feed = (data ?? {}) as {
    offers?: Record<string, unknown>[];
    job?: Record<string, unknown> | null;
  };
  const offers: LocalOffer[] = (feed.offers ?? []).map((o) => ({
    id: String(o.id),
    jobId: String(o.job_id),
    expiresAt: String(o.expires_at),
    distanceM: Number(o.distance_m) || 0,
    ref: String(o.ref ?? ""),
    pickup: String(o.pickup ?? ""),
    drop: String(o.drop ?? ""),
    earningMinor: Number(o.earning_minor) || 0,
    tripM: Number(o.trip_m) || 0,
  }));
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section"
        style={{ paddingTop: 24 }}
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
      >
        <p style={{ display: "flex", justifyContent: "space-between" }}>
          <Link href={`/rider?lang=${lang}`}>←</Link>
          <Link className="rx-langswitch" lang={other} href={`/rider/local?lang=${other}`}>
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </p>
        <h1 className="rx-h2">{RIDER_LOCAL_TEXT[lang].title}</h1>
        <RiderLocal lang={lang} offers={offers} job={feed.job ? parseLocalJob(feed.job) : null} />
      </main>
      <SiteFooter />
    </>
  );
}
