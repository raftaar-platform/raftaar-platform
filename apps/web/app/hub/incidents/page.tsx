import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { GRACE_HOURS } from "@raftaar/domain";
import { IncidentDesk } from "../../../components/hub/IncidentDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import {
  type Incident,
  INCIDENT_TEXT,
  type IncidentKind,
  parseOperatorRows,
} from "../../../lib/hub/incidents";
import { requireStaffDevice } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Incidents", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface DbIncident {
  id: number;
  kind: IncidentKind;
  details: { awb?: string } | null;
  created_at: string;
  resolved_at: string | null;
  resolution_note: string | null;
  crates: { code: string } | null;
}

/** Destination incidents and bus operator scorecard (T-134, FL-13). */
export default async function IncidentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = INCIDENT_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub/incidents");

  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  if (!chosen) notFound();

  const [{ data: rows }, { data: counts }] = await Promise.all([
    supabase
      .from("linehaul_exceptions")
      .select("id, kind, details, created_at, resolved_at, resolution_note, crates(code)")
      .eq("node_id", chosen.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("linehaul_operator_counts", { p_days: 30, p_grace_hours: GRACE_HOURS }),
  ]);
  const list: Incident[] = ((rows ?? []) as unknown as DbIncident[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    crate: r.crates?.code ?? "—",
    awb: r.details?.awb ?? null,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
    note: r.resolution_note,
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
            {t.title}: <span className="rx-ltr">{chosen.code}</span>
          </h1>
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/hub/incidents?lang=${other}&node=${chosen.id}`}
          >
            {other === "ur" ? "اردو" : "English"}
          </Link>
        </div>
        <p>
          <Link href={`/hub?lang=${lang}&node=${chosen.id}`}>{t.back}</Link>
        </p>
        <IncidentDesk
          lang={lang}
          open={list.filter((i) => !i.resolvedAt)}
          closed={list.filter((i) => i.resolvedAt).slice(0, 20)}
          operators={parseOperatorRows(counts)}
        />
      </main>
      <SiteFooter />
    </>
  );
}
