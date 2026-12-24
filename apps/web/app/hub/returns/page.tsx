import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { type OpenBatch, ReturnsDesk } from "../../../components/hub/ReturnsDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { groupBySeller, parseReturns, RETURN_TEXT } from "../../../lib/hub/returns";
import { requireStaffDevice } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Returns", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Returns to seller (T-136, FL-17): start, batch per seller, hand over within 48 hours. */
export default async function ReturnsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = RETURN_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub/returns");

  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  if (!chosen) notFound();

  const [{ data: list }, { data: open }] = await Promise.all([
    supabase.rpc("hub_returns", { p_node: chosen.id }),
    supabase
      .from("rto_batches")
      .select("id, code, sellers(business_name)")
      .eq("node_id", chosen.id)
      .eq("status", "OPEN")
      .order("created_at"),
  ]);
  const groups = groupBySeller(parseReturns(list, new Date()));
  const batches: OpenBatch[] = (
    (open ?? []) as unknown as {
      id: string;
      code: string;
      sellers: { business_name: string } | null;
    }[]
  ).map((b) => ({ id: b.id, code: b.code, seller: b.sellers?.business_name ?? "—" }));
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
            {t.title}: <span className="rx-ltr">{chosen.code}</span>
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub/returns?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
        </p>
        <ReturnsDesk lang={lang} node={chosen.id} groups={groups} batches={batches} />
      </main>
      <SiteFooter />
    </>
  );
}
