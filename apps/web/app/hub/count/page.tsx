import type { Metadata } from "next";
import { openHubPage } from "../../../lib/hub/hub-page";
import Link from "next/link";
import { businessDate } from "@raftaar/domain";
import { type ClosedCount, CountDesk } from "../../../components/hub/CountDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { COUNT_TEXT } from "../../../lib/hub/stock-count";
import { hubPhotosFor } from "../../../lib/hub/hub-photos";

export const metadata: Metadata = { title: "Stock count", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Daily blind stock count and day close (T-137, FL-32). */
export default async function CountPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = COUNT_TEXT[lang];
  const { supabase, chosen } = await openHubPage("/hub/count", sp.node);

  // Only closed counts are readable (the open one stays blind).
  const { data: rows } = await supabase
    .from("stock_counts")
    .select("id, business_date, expected, counted, missing, extra, close_note")
    .eq("node_id", chosen.id)
    .order("business_date", { ascending: false })
    .limit(8);
  const closed: ClosedCount[] = (
    (rows ?? []) as {
      id: string;
      business_date: string;
      expected: number | null;
      counted: number | null;
      missing: string[] | null;
      extra: string[] | null;
      close_note: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    date: r.business_date,
    expected: r.expected ?? 0,
    counted: r.counted ?? 0,
    missing: r.missing ?? [],
    extra: r.extra ?? [],
    note: r.close_note,
  }));
  const today = businessDate(new Date());
  const todayClosed = closed.find((c) => c.date === today) ?? null;
  // Photos of recent counts, including today's open (blind) one: photos are not count data.
  const { data: photoRows } = await supabase
    .from("hub_photos")
    .select("count_id")
    .eq("node_id", chosen.id)
    .not("count_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(60);
  const countIds = [
    ...new Set([
      ...closed.flatMap((c) => (c.id ? [c.id] : [])),
      ...((photoRows ?? []) as { count_id: string }[]).map((r) => r.count_id),
    ]),
  ];
  const photos = await hubPhotosFor(supabase, "count", countIds);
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
            {t.title}: <span className="rx-ltr">{chosen.code}</span> ·{" "}
            <span className="rx-ltr">{today}</span>
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub/count?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
        </p>
        <CountDesk
          lang={lang}
          node={chosen.id}
          photos={photos}
          todayClosed={todayClosed}
          history={closed.filter((c) => c.date !== today)}
        />
      </main>
      <SiteFooter />
    </>
  );
}
