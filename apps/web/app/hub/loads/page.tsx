import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { minorToRupees, pkTime } from "../../../lib/load-board";
import { requireStaffDevice } from "../../../lib/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { awardLoad, cancelLoad, markNoShow, postLoad } from "./actions";

export const metadata: Metadata = { title: "Load board", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface LoadRow {
  id: string;
  status: string;
  crates: number;
  pickup_after: string;
  arrive_by: string;
  bid_deadline: string;
  ceiling_minor: number;
  awarded_bid_id: string | null;
  manifests: { code: string; status: string } | null;
  freight_bids:
    | {
        id: string;
        price_minor: number;
        arrive_eta: string;
        status: string;
        transport_operators: { name: string } | null;
      }[]
    | null;
}

/** Origin hub: post draft manifests to verified truck and van owners and pick the winner (T-306). */
export default async function LoadsPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireStaffDevice(supabase, "/hub/loads");

  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  if (!chosen) notFound();

  const { data: corr } = await supabase
    .from("corridors")
    .select("id, nodes!corridors_destination_node_id_fkey(code)")
    .eq("origin_node_id", chosen.id)
    .eq("active", true);
  const corridors = (corr ?? []) as unknown as { id: string; nodes: { code: string } | null }[];
  const ids = corridors.map((c) => c.id);
  const dest = new Map(corridors.map((c) => [c.id, c.nodes?.code ?? "?"]));

  const [{ data: drafts }, { data: loads }] = await Promise.all([
    ids.length
      ? supabase
          .from("manifests")
          .select("id, code, corridor_id, freight_loads(id)")
          .in("corridor_id", ids)
          .eq("status", "DRAFT")
          .is("carrier_contract_id", null)
          .order("created_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
    ids.length
      ? supabase
          .from("freight_loads")
          .select(
            "id, status, crates, pickup_after, arrive_by, bid_deadline, ceiling_minor, awarded_bid_id, manifests(code, status), freight_bids(id, price_minor, arrive_eta, status, transport_operators(name))",
          )
          .in("corridor_id", ids)
          .gte("posted_at", new Date(Date.now() - 14 * 864e5).toISOString())
          .order("posted_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
  ]);
  const toPost = (
    (drafts ?? []) as unknown as {
      id: string;
      code: string;
      corridor_id: string;
      freight_loads: unknown[] | { id: string } | null;
    }[]
  ).filter(
    (m) => !m.freight_loads || (Array.isArray(m.freight_loads) && m.freight_loads.length === 0),
  );
  const rows = (loads ?? []) as unknown as LoadRow[];
  const msg = one(sp.msg);

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 820 }}>
        <h1 className="rx-h2">Load board · {chosen.code}</h1>
        <p className="rx-muted">
          Post a draft manifest for verified truck and van owners (an active per-trip contract on
          the route). Lowest fare wins; on a tie, the earlier arrival. The award sets the
          manifest&apos;s carrier and trip fare, which is paid on arrival.
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}

        <h2 className="rx-h3">Post a load</h2>
        {toPost.length === 0 ? <p>No draft manifests without a carrier.</p> : null}
        {toPost.map((m) => (
          <form
            key={m.id}
            action={postLoad}
            className="rx-card rx-crates__box"
            style={{ marginBottom: 12 }}
          >
            <input type="hidden" name="node" value={chosen.id} />
            <input type="hidden" name="manifest" value={m.id} />
            <p>
              <strong className="rx-ltr">{m.code}</strong> → {dest.get(m.corridor_id)}
            </p>
            <label className="rx-field">
              <span className="rx-field__label">Highest fare (Rs)</span>
              <input className="rx-input" name="ceiling" inputMode="numeric" required />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">Bids close (Pakistan time)</span>
              <input className="rx-input" name="deadline" type="datetime-local" required />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">Pick up after</span>
              <input className="rx-input" name="pickup" type="datetime-local" required />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">Deliver by</span>
              <input className="rx-input" name="arrive" type="datetime-local" required />
            </label>
            <button className="rx-btn rx-btn--primary" type="submit">
              Post to board
            </button>
          </form>
        ))}

        <h2 className="rx-h3">Loads (last 14 days)</h2>
        {rows.length === 0 ? <p>No loads yet.</p> : null}
        {rows.map((l) => {
          const bids = [...(l.freight_bids ?? [])].sort(
            (a, b) => a.price_minor - b.price_minor || a.arrive_eta.localeCompare(b.arrive_eta),
          );
          return (
            <section key={l.id} className="rx-card rx-crates__box" style={{ marginBottom: 12 }}>
              <p>
                <strong className="rx-ltr">{l.manifests?.code}</strong> · {l.status} · {l.crates}{" "}
                crates · up to {minorToRupees(l.ceiling_minor)} · bids close{" "}
                {pkTime(l.bid_deadline)}
              </p>
              <ul>
                {bids.map((b) => (
                  <li key={b.id}>
                    {b.transport_operators?.name}: {minorToRupees(b.price_minor)}, arrives{" "}
                    {pkTime(b.arrive_eta)} — {b.status}
                  </li>
                ))}
                {bids.length === 0 ? <li>No bids yet.</li> : null}
              </ul>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {l.status === "OPEN" ? (
                  <>
                    <form action={awardLoad}>
                      <input type="hidden" name="node" value={chosen.id} />
                      <input type="hidden" name="load" value={l.id} />
                      <button className="rx-btn rx-btn--primary" type="submit">
                        Award lowest bid
                      </button>
                    </form>
                    <form action={cancelLoad}>
                      <input type="hidden" name="node" value={chosen.id} />
                      <input type="hidden" name="load" value={l.id} />
                      <button className="rx-btn" type="submit">
                        Cancel
                      </button>
                    </form>
                  </>
                ) : null}
                {l.status === "AWARDED" && l.manifests?.status === "DRAFT" ? (
                  <form action={markNoShow}>
                    <input type="hidden" name="node" value={chosen.id} />
                    <input type="hidden" name="load" value={l.id} />
                    <button className="rx-btn" type="submit">
                      Winner did not come
                    </button>
                  </form>
                ) : null}
              </div>
            </section>
          );
        })}
      </main>
      <SiteFooter />
    </>
  );
}
