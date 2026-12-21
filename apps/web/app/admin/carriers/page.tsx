import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { rs } from "../../../lib/cash-desk";
import { requireVerifiedStaff } from "../../../lib/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { approveContract, endContract, saveContract } from "./actions";

export const metadata: Metadata = { title: "Carriers", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const MSG: Record<string, string> = {
  drafted: "Contract drafted. Another admin or finance person must approve it.",
  ok: "Saved.",
  same_person: "Two-person rule: someone else must approve this contract.",
  not_draft: "Only a draft can be approved.",
  ended: "This contract has already ended.",
  date: "The last day cannot be before the contract started.",
  ADMIN_OR_FINANCE_ONLY: "Only admins or finance can manage carrier contracts.",
  OPERATOR_NOT_ACTIVE: "Choose an active carrier.",
  CORRIDOR_REQUIRED: "A monthly hold rent needs its route.",
  CONTRACT_TERMS: "Monthly hold needs a rent; per box needs a box rate; per trip needs neither.",
  failed: "Could not save. Try again.",
};
const TYPE_LABEL: Record<string, string> = {
  MONTHLY_HOLD: "Monthly hold rent",
  PER_BOX: "Per crate",
  PER_TRIP: "Per trip (agreed each time)",
};

/** Carrier contracts and what we owe each carrier this month (T-149, FL-31). */
export default async function CarriersPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/carriers");
  const sp = await searchParams;
  const pkMonth = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7);
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : pkMonth;
  const r = typeof sp.r === "string" ? sp.r : "";
  const [{ data: report, error }, { data: ops }, { data: cors }, { data: cons }] =
    await Promise.all([
      supabase.rpc("carrier_cost_report", { p_month: `${month}-01` }),
      supabase
        .from("transport_operators")
        .select("id, name, kind")
        .eq("active", true)
        .order("name"),
      supabase
        .from("corridors")
        .select(
          "id, origin:nodes!corridors_origin_node_id_fkey(code), dest:nodes!corridors_destination_node_id_fkey(code)",
        )
        .eq("active", true),
      supabase
        .from("carrier_contracts")
        .select(
          "id, type, status, monthly_rent_minor, box_rate_minor, terms, valid_from, valid_to, corridor_id, transport_operators(name)",
        )
        .neq("status", "ENDED")
        .order("created_at", { ascending: false }),
    ]);
  if (error) notFound();
  const corridors = (cors ?? []) as unknown as {
    id: string;
    origin: { code: string } | null;
    dest: { code: string } | null;
  }[];
  const route = (id: unknown) => {
    const c = corridors.find((x) => x.id === id);
    return c ? `${c.origin?.code ?? "?"} → ${c.dest?.code ?? "?"}` : "any route";
  };

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Carriers</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Buses and trucks carry our crates hub to hub
          and unload at our hub near their terminal. Add carriers in{" "}
          <Link href="/admin/network#operators">Network</Link>. Hub staff pick the contract on each
          manifest.
        </p>
        {MSG[r] ? (
          <Banner tone={r === "ok" || r === "drafted" ? "success" : "danger"}>{MSG[r]}</Banner>
        ) : null}

        <section className="rx-card">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            What we owe carriers
          </h2>
          <form method="get" className="rx-crates__receive">
            <input
              className="rx-input rx-ltr"
              type="month"
              name="month"
              defaultValue={month}
              max={pkMonth}
            />
            <button type="submit" className="rx-btn rx-btn--secondary">
              Show
            </button>
          </form>
          <div className="rx-rate-table" role="region" aria-label="Carrier costs" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Carrier</th>
                  <th>Hold rent</th>
                  <th>Crates</th>
                  <th>Per crate</th>
                  <th>Trips</th>
                  <th>Per trip</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {((report ?? []) as Row[]).map((x) => (
                  <tr key={String(x.operator)}>
                    <td>
                      {String(x.operator)}{" "}
                      <span className="rx-field__hint">({String(x.kind).replace("_", " ")})</span>
                    </td>
                    <td>{rs(Number(x.rent_minor))}</td>
                    <td>{String(x.crates)}</td>
                    <td>{rs(Number(x.box_minor))}</td>
                    <td>{String(x.trips)}</td>
                    <td>{rs(Number(x.trip_minor))}</td>
                    <td>
                      <strong>{rs(Number(x.total_minor))}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="rx-field__hint">
            Paying carriers from the system comes in a later step; for now this is the statement.
          </p>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Contracts
          </h2>
          <ul className="rx-crates__list">
            {((cons ?? []) as Row[]).map((c) => (
              <li key={String(c.id)} className="rx-crates__crate">
                <strong>{(c.transport_operators as { name: string } | null)?.name}</strong> ·{" "}
                {TYPE_LABEL[String(c.type)]} · {route(c.corridor_id)}
                {c.monthly_rent_minor ? ` · ${rs(Number(c.monthly_rent_minor))}/month` : ""}
                {c.box_rate_minor ? ` · ${rs(Number(c.box_rate_minor))}/crate` : ""} · from{" "}
                {String(c.valid_from)}
                {c.terms ? ` · ${String(c.terms)}` : ""} ·{" "}
                <span className="rx-chip">{String(c.status)}</span>
                {c.status === "DRAFT" ? (
                  <form
                    action={approveContract}
                    style={{ display: "inline", marginInlineStart: 8 }}
                  >
                    <input type="hidden" name="id" value={String(c.id)} />
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      Approve
                    </button>
                  </form>
                ) : null}
                <form action={endContract} style={{ display: "inline", marginInlineStart: 8 }}>
                  <input type="hidden" name="id" value={String(c.id)} />
                  <input
                    className="rx-input rx-ltr"
                    type="date"
                    name="last"
                    aria-label="Last day"
                  />
                  <button type="submit" className="rx-btn rx-btn--secondary">
                    End
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <form action={saveContract} className="rx-kyc__form" style={{ marginTop: 12 }}>
            <select name="operator" className="rx-input rx-select" required>
              {((ops ?? []) as { id: string; name: string; kind: string }[]).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.kind.replace("_", " ")})
                </option>
              ))}
            </select>
            <select name="type" className="rx-input rx-select">
              {Object.entries(TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select name="corridor" className="rx-input rx-select" defaultValue="">
              <option value="">Any route</option>
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {route(c.id)}
                </option>
              ))}
            </select>
            <input
              className="rx-input rx-ltr"
              name="rent"
              inputMode="numeric"
              placeholder="Monthly rent, Rs (hold only)"
            />
            <input
              className="rx-input rx-ltr"
              name="box"
              inputMode="numeric"
              placeholder="Rate per crate, Rs (per crate only)"
            />
            <input
              className="rx-input"
              name="terms"
              maxLength={500}
              placeholder="Terms, e.g. rear hold, door 2"
            />
            <input className="rx-input rx-ltr" type="date" name="from" aria-label="Starts" />
            <button type="submit" className="rx-btn rx-btn--primary">
              Draft contract
            </button>
          </form>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
