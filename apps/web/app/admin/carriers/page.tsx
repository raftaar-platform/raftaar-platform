import { EmptyRow } from "../../../components/ui/EmptyRow";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";

import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import {
  approveCarrierPayment,
  approveContract,
  endContract,
  recordCarrierPayment,
  releaseCarrierLine,
  saveContract,
} from "./actions";
import { rs } from "../../../lib/shared/format";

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
  pay_ok: "Saved. A second admin or finance person approves the payment before it is booked.",
  pay_input: "Check the carrier, amount, method and date.",
  pay_amount: "Enter the amount in rupees.",
  pay_reference: "Enter the bank or wallet transaction reference.",
  pay_date: "Check the payment date.",
  pay_more_than_owed:
    "That is more than we owe this carrier (held loads and payments waiting for approval are excluded).",
  pay_same_person: "Two-person rule: someone else must approve this payment.",
  pay_not_pending: "This payment is already approved.",
  line_ok: "Released: the load is now payable.",
  line_not_held: "This load is not on hold.",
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
  const [
    { data: report, error },
    { data: ops },
    { data: cors },
    { data: cons },
    { data: payables },
    { data: pending },
    { data: heldLines },
  ] = await Promise.all([
    supabase.rpc("carrier_cost_report", { p_month: `${month}-01` }),
    supabase.from("transport_operators").select("id, name, kind").eq("active", true).order("name"),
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
    supabase.rpc("carrier_payables"),
    supabase
      .from("carrier_payments")
      .select("id, amount_minor, method, reference, paid_on, transport_operators(name)")
      .eq("status", "PENDING")
      .order("created_at"),
    supabase
      .from("carrier_bill_lines")
      .select(
        "id, kind, amount_minor, hold_reason, created_at, transport_operators(name), manifests(code)",
      )
      .eq("held", true)
      .order("created_at"),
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
          <Banner tone={["ok", "drafted", "pay_ok", "line_ok"].includes(r) ? "success" : "danger"}>
            {MSG[r]}
          </Banner>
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
                {(report ?? []).length === 0 ? (
                  <EmptyRow cols={7} text="No carrier trips in this period." />
                ) : null}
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
            This statement counts by departure month; payables below are booked on arrival.
          </p>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Payables and payments
          </h2>
          <p className="rx-field__hint">
            Booked when a bus or truck arrives at our hub (per crate, per trip) and at month end
            (hold rent). Loads with a shortage or seal problem stay on hold until released. Paid
            from the company account; a second person approves.
          </p>
          <div className="rx-rate-table" role="region" aria-label="Carrier payables" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Carrier</th>
                  <th>Booked</th>
                  <th>On hold</th>
                  <th>Paid</th>
                  <th>Awaiting approval</th>
                  <th>To pay</th>
                </tr>
              </thead>
              <tbody>
                {(payables ?? []).length === 0 ? (
                  <EmptyRow cols={6} text="Nothing owed to carriers." />
                ) : null}
                {((payables ?? []) as Row[]).map((x) => (
                  <tr key={String(x.operator_id)}>
                    <td>{String(x.operator)}</td>
                    <td>{rs(Number(x.booked_minor))}</td>
                    <td>{rs(Number(x.held_minor))}</td>
                    <td>{rs(Number(x.paid_minor))}</td>
                    <td>{rs(Number(x.pending_minor))}</td>
                    <td>
                      <strong>{rs(Number(x.to_pay_minor))}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form action={recordCarrierPayment} className="rx-kyc__form" style={{ marginTop: 12 }}>
            <select name="operator" className="rx-input rx-select" required aria-label="Carrier">
              {((payables ?? []) as Row[]).map((x) => (
                <option key={String(x.operator_id)} value={String(x.operator_id)}>
                  {String(x.operator)}
                </option>
              ))}
            </select>
            <input
              className="rx-input rx-ltr"
              name="amount"
              inputMode="numeric"
              placeholder="Amount, Rs"
              required
            />
            <select name="method" className="rx-input rx-select" aria-label="Method">
              <option value="bank_transfer">Bank transfer</option>
              <option value="raast">Raast</option>
              <option value="jazzcash">JazzCash</option>
              <option value="easypaisa">Easypaisa</option>
              <option value="cheque">Cheque</option>
            </select>
            <input
              className="rx-input rx-ltr"
              name="reference"
              placeholder="Transaction reference"
              required
            />
            <input
              className="rx-input rx-ltr"
              type="date"
              name="on"
              aria-label="Paid on"
              required
            />
            <button type="submit" className="rx-btn rx-btn--primary">
              Record payment
            </button>
          </form>
          <ul className="rx-crates__list" style={{ marginTop: 12 }}>
            {(pending ?? []).length === 0 && (heldLines ?? []).length === 0 ? (
              <li className="rx-empty">No payments waiting for approval and nothing on hold.</li>
            ) : null}
            {((pending ?? []) as Row[]).map((p) => (
              <li key={String(p.id)} className="rx-crates__crate">
                {(p.transport_operators as { name: string } | null)?.name} ·{" "}
                {rs(Number(p.amount_minor))} · {String(p.method).replace("_", " ")} ·{" "}
                <span className="rx-ltr">{String(p.reference)}</span> · paid {String(p.paid_on)}
                <form
                  action={approveCarrierPayment}
                  style={{ display: "inline", marginInlineStart: 8 }}
                >
                  <input type="hidden" name="id" value={String(p.id)} />
                  <button type="submit" className="rx-btn rx-btn--secondary">
                    Approve
                  </button>
                </form>
              </li>
            ))}
            {((heldLines ?? []) as Row[]).map((l) => (
              <li key={String(l.id)} className="rx-crates__crate">
                On hold: {(l.transport_operators as { name: string } | null)?.name} ·{" "}
                {(l.manifests as { code: string } | null)?.code ?? String(l.kind)} ·{" "}
                {rs(Number(l.amount_minor))} · {String(l.hold_reason ?? "")}
                <form
                  action={releaseCarrierLine}
                  style={{ display: "inline", marginInlineStart: 8 }}
                >
                  <input type="hidden" name="id" value={String(l.id)} />
                  <button type="submit" className="rx-btn rx-btn--secondary">
                    Release
                  </button>
                </form>
              </li>
            ))}
          </ul>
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
