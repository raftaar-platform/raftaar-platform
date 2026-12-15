import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { type CrateRow, CrateDesk } from "../../../components/hub/CrateDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { CRATE_TEXT } from "../../../lib/crates";
import { requireStaffDevice } from "../../../lib/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Crates", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface DbCrate {
  id: string;
  code: string;
  status: string;
  origin_node_id: string;
  destination_node_id: string;
  crate_parcels: { count: number }[] | null;
}

/** Crate and seal desk (T-131, FL-11): open, fill and seal outgoing crates; receive arriving ones. */
export default async function CratesPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = CRATE_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub/crates");

  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string; type?: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  if (!chosen) {
    return (
      <>
        <SiteHeader />
        <main className="rx-container rx-section">
          <Banner tone="info">
            {lang === "ur"
              ? "یہ صفحہ صرف ہب کے عملے کے لیے ہے۔"
              : "This page is for hub staff only."}
          </Banner>
        </main>
        <SiteFooter />
      </>
    );
  }

  const [{ data: allNodes }, { data: crates }] = await Promise.all([
    supabase
      .from("nodes")
      .select("id, code, type")
      .in("type", ["city_hub", "gateway"])
      .neq("id", chosen.id)
      .order("code"),
    supabase
      .from("crates")
      .select("id, code, status, origin_node_id, destination_node_id, crate_parcels(count)")
      .or(`origin_node_id.eq.${chosen.id},destination_node_id.eq.${chosen.id}`)
      .in("status", ["OPEN", "SEALED", "IN_TRANSIT"])
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const codeOf = new Map<string, string>(
    ((allNodes ?? []) as { id: string; code: string }[]).map((n) => [n.id, n.code]),
  );
  const rows = (crates ?? []) as DbCrate[];
  const row = (c: DbCrate, other: string): CrateRow => ({
    id: c.id,
    code: c.code,
    status: c.status,
    otherEnd: codeOf.get(other) ?? "—",
    parcels: c.crate_parcels?.[0]?.count ?? 0,
  });
  const outgoing = rows
    .filter((c) => c.origin_node_id === chosen.id && c.status !== "IN_TRANSIT")
    .map((c) => row(c, c.destination_node_id));
  const incoming = rows
    .filter((c) => c.destination_node_id === chosen.id && c.status === "IN_TRANSIT")
    .map((c) => row(c, c.origin_node_id));
  const destinations = ((allNodes ?? []) as { id: string; code: string }[]).map((n) => ({
    id: n.id,
    label: n.code,
  }));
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
            {t.title}: <span className="rx-ltr">{chosen.code}</span> · {chosen.city}
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub/crates?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
        </p>
        <CrateDesk
          key={chosen.id}
          lang={lang}
          node={chosen.id}
          destinations={destinations}
          outgoing={outgoing}
          incoming={incoming}
        />
      </main>
      <SiteFooter />
    </>
  );
}
