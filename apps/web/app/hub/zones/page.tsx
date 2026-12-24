import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ZoneEditor, type ZoneRow } from "../../../components/hub/ZoneEditor";
import { parseBoard } from "../../../lib/hub/hub";
import { requireStaffDevice } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Delivery areas", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Delivery areas of a hub (T-135): keywords and usual rider, used to sort parcels. */
export default async function ZonesPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub/zones");

  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  if (!chosen) notFound();

  const [{ data: zoneRows }, { data: boardData }] = await Promise.all([
    supabase
      .from("delivery_zones")
      .select("id, name, keywords, usual_rider_id, active")
      .eq("node_id", chosen.id)
      .order("sort_order")
      .order("name"),
    supabase.rpc("hub_board", { p_node: chosen.id }),
  ]);
  const zones: ZoneRow[] = (
    (zoneRows ?? []) as {
      id: string;
      name: string;
      keywords: string[];
      usual_rider_id: string | null;
      active: boolean;
    }[]
  ).map((z) => ({
    id: z.id,
    name: z.name,
    keywords: z.keywords,
    usualRider: z.usual_rider_id,
    active: z.active,
  }));
  const riders = parseBoard(boardData).riders.map((r) => ({ id: r.id, name: r.name }));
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
            {lang === "ur" ? "ڈیلیوری علاقے" : "Delivery areas"}:{" "}
            <span className="rx-ltr">{chosen.code}</span>
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub/zones?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>
            {lang === "ur" ? "ہب پر واپس" : "Back to hub"}
          </Link>
        </p>
        <ZoneEditor lang={lang} node={chosen.id} zones={zones} riders={riders} />
      </main>
      <SiteFooter />
    </>
  );
}
