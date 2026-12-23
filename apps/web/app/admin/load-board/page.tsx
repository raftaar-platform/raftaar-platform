import type { Metadata } from "next";
import { LinkDesk } from "../../../components/board/LinkDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { minorToRupees, pkTime } from "../../../lib/load-board";
import { SITE_URL } from "../../../lib/site-map";
import { requireVerifiedStaff } from "../../../lib/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Load board links", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Admin: personal board links for verified truck and van owners, and how the board is doing (T-306). */
export default async function LoadBoardAdmin() {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/load-board");

  const [{ data: ops }, { data: links }, { data: contracts }, { data: loads }] = await Promise.all([
    supabase.from("transport_operators").select("id, name, kind").eq("active", true).order("name"),
    supabase.from("board_links").select("operator_id, revoked_at, no_shows, suspended_until"),
    supabase
      .from("carrier_contracts")
      .select("operator_id, corridor_id")
      .eq("type", "PER_TRIP")
      .eq("status", "ACTIVE"),
    supabase
      .from("freight_loads")
      .select("id, status, posted_at, ceiling_minor, freight_bids(price_minor, status)")
      .gte("posted_at", new Date(Date.now() - 30 * 864e5).toISOString()),
  ]);
  const linkOf = new Map(
    (
      (links ?? []) as {
        operator_id: string;
        revoked_at: string | null;
        no_shows: number;
        suspended_until: string | null;
      }[]
    ).map((l) => [l.operator_id, l]),
  );
  const verified = new Set(
    ((contracts ?? []) as { operator_id: string }[]).map((c) => c.operator_id),
  );
  const all = (loads ?? []) as {
    status: string;
    ceiling_minor: number;
    freight_bids: { price_minor: number; status: string }[] | null;
  }[];
  const awarded = all.filter((l) => l.status === "AWARDED");
  const saved = awarded.reduce((s, l) => {
    const w = (l.freight_bids ?? []).find((b) => b.status === "ACCEPTED");
    return s + (w ? l.ceiling_minor - w.price_minor : 0);
  }, 0);
  const bids = all.reduce((s, l) => s + (l.freight_bids?.length ?? 0), 0);
  const origin = SITE_URL;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 820 }}>
        <h1 className="rx-h2">Load board</h1>
        <p className="rx-muted">
          Only carriers with an approved, active per-trip contract can see and bid on loads (all
          active routes). Links are personal; making a new one closes the old one.
        </p>
        <p>
          Last 30 days: {all.length} loads, {awarded.length} awarded, {bids} bids, saved against
          highest fares {minorToRupees(saved)}.
        </p>
        {((ops ?? []) as { id: string; name: string; kind: string }[]).map((o) => {
          const l = linkOf.get(o.id);
          const open = Boolean(l && !l.revoked_at);
          return (
            <section key={o.id} className="rx-card rx-crates__box" style={{ marginBottom: 12 }}>
              <p>
                <strong>{o.name}</strong> · {o.kind.replace("_", " ")} ·{" "}
                {verified.has(o.id)
                  ? "per-trip contract active"
                  : "no per-trip contract (cannot bid)"}
                {open ? " · link open" : ""}
                {l?.no_shows ? ` · no-shows ${l.no_shows}` : ""}
                {l?.suspended_until && new Date(l.suspended_until) > new Date()
                  ? ` · suspended until ${pkTime(l.suspended_until)}`
                  : ""}
              </p>
              <LinkDesk operator={o.id} name={o.name} hasLink={open} origin={origin} />
            </section>
          );
        })}
      </main>
      <SiteFooter />
    </>
  );
}
