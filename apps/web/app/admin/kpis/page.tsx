import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { kpiRange, kpiTiles } from "../../../lib/admin/kpis";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "KPIs", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pkToday = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);

/** Control-tower KPIs (T-147, Pack 4). Every number is a count from the database; see docs/kpi-definitions.md. */
export default async function KpiPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/kpis");
  const sp = await searchParams;
  const range = kpiRange(one(sp.from), one(sp.to), pkToday());
  const nodeParam = one(sp.node);
  const node = nodeParam && /^[0-9a-f-]{36}$/.test(nodeParam) ? nodeParam : null;
  const [{ data, error }, { data: nodes }] = await Promise.all([
    supabase.rpc("kpi_summary", { p_from: range.from, p_to: range.to, p_node: node }),
    supabase
      .from("nodes")
      .select("id, code")
      .in("type", ["city_hub", "gateway"])
      .eq("active", true)
      .order("code"),
  ]);
  if (error) notFound();
  const tiles = kpiTiles(data);

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">KPIs</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Green meets the working target, red misses it,
          grey has no data yet. Targets are starting points to confirm.
        </p>
        <form method="get" className="rx-crates__receive">
          <input
            className="rx-input rx-ltr"
            type="date"
            name="from"
            defaultValue={range.from}
            aria-label="From"
          />
          <input
            className="rx-input rx-ltr"
            type="date"
            name="to"
            defaultValue={range.to}
            max={pkToday()}
            aria-label="To"
          />
          <select
            className="rx-input rx-select"
            name="node"
            defaultValue={node ?? ""}
            aria-label="Hub"
          >
            <option value="">All hubs</option>
            {((nodes ?? []) as { id: string; code: string }[]).map((n) => (
              <option key={n.id} value={n.id}>
                {n.code}
              </option>
            ))}
          </select>
          <button type="submit" className="rx-btn rx-btn--secondary">
            Show
          </button>
        </form>
        <div className="rx-kpi-grid">
          {tiles.map((t) => (
            <section key={t.key} className={`rx-card rx-kpi rx-kpi--${t.state}`}>
              <h2 className="rx-kpi__title">{t.title}</h2>
              <p className="rx-kpi__value rx-ltr">
                {t.value === null ? "—" : `${t.value}${t.unit === "%" ? "%" : ` ${t.unit}`}`}
              </p>
              <p className="rx-field__hint">{t.detail}</p>
              <p className="rx-field__hint">Target {t.target}</p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
