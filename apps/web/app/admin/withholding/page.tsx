import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";

import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { approveDeposit, recordDeposit, saveTaxStatus } from "./actions";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Tax withheld on COD", robots: { index: false } };
export const dynamic = "force-dynamic";

const MSG: Record<string, string> = {
  ok: "Saved.",
  ntn: "NTN must be 7 digits (with an optional check digit) or a 13-digit CNIC.",
  ntn_required: "An active taxpayer needs an NTN.",
  status: "Choose a status.",
  failed: "Could not save. Only finance or admin with two-step sign-in can change this.",
  dates: "Check the period and the deposit date.",
  cpr: "Enter the CPR number from the FBR payment receipt.",
  amount: "Enter the amount in rupees.",
  more_than_withheld: "That is more than is still to deposit for this tax.",
  duplicate: "This CPR number is already recorded.",
  same_person: "Two-person rule: someone else must approve this deposit.",
  not_pending: "This deposit is already approved.",
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Current quarter in Pakistan time, as yyyy-mm-dd bounds. */
function quarter(): [string, string] {
  const d = new Date(Date.now() + 5 * 3600_000);
  const y = d.getUTCFullYear();
  const q = Math.floor(d.getUTCMonth() / 3);
  const end = new Date(Date.UTC(y, q * 3 + 3, 0));
  return [`${y}-${String(q * 3 + 1).padStart(2, "0")}-01`, end.toISOString().slice(0, 10)];
}

/** Income tax withheld on COD for e-commerce sellers, and sellers' tax status (T-175, ADR 0033). */
export default async function WithholdingPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/withholding");
  const sp = await searchParams;
  const [qFrom, qTo] = quarter();
  const from = typeof sp.from === "string" && DATE.test(sp.from) ? sp.from : qFrom;
  const to = typeof sp.to === "string" && DATE.test(sp.to) ? sp.to : qTo;
  const r = typeof sp.r === "string" ? sp.r : "";
  const keep = `&from=${from}&to=${to}`;
  const [{ data: st, error }, { data: sellers }, { data: rules }, { data: deposits }] =
    await Promise.all([
      supabase.rpc("wht_statement", { p_from: from, p_to: to }),
      supabase
        .from("sellers")
        .select("id, business_name, ntn, atl_status, atl_checked_at, status")
        .in("status", ["active", "suspended"])
        .order("business_name"),
      supabase
        .from("withholding_rules")
        .select("name, atl_rate_bps, non_atl_rate_bps, effective_from, source_url"),
      supabase
        .from("wht_deposits")
        .select("id, kind, period_from, period_to, cpr_number, amount_minor, deposited_on, status")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
  if (error) notFound();
  const s = (st ?? {}) as {
    rows?: Record<string, unknown>[];
    total_withheld_minor?: number;
    payable_balance_minor?: number;
    by_kind?: Record<string, { withheld_minor: number; outstanding_minor: number }>;
  };
  const KIND: Record<string, string> = {
    income_tax: "Income tax (s.6A)",
    sales_tax: "Sales tax (Eleventh Schedule)",
  };
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Tax withheld on COD</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Income tax on cash-on-delivery for e-commerce
          sellers is deducted before payout and deposited with FBR.{" "}
          {((rules ?? []) as Record<string, unknown>[]).map((x) => (
            <span key={String(x.name)}>
              {String(x.name)}: {Number(x.atl_rate_bps) / 100}% on the Active Taxpayers List,{" "}
              {Number(x.non_atl_rate_bps) / 100}% otherwise, from {String(x.effective_from)} (
              <a href={String(x.source_url)} rel="noreferrer" target="_blank">
                source
              </a>
              ).{" "}
            </span>
          ))}
          Counter walk-ins are not withheld.
        </p>
        {MSG[r] ? <Banner tone={r === "ok" ? "success" : "danger"}>{MSG[r]}</Banner> : null}

        <section className="rx-card">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Statement
          </h2>
          <form method="get" className="rx-crates__receive">
            <input
              className="rx-input rx-ltr"
              type="date"
              name="from"
              defaultValue={from}
              aria-label="From"
            />
            <input
              className="rx-input rx-ltr"
              type="date"
              name="to"
              defaultValue={to}
              aria-label="To"
            />
            <button type="submit" className="rx-btn rx-btn--secondary">
              Show
            </button>
          </form>
          <div className="rx-rate-table" role="region" aria-label="Tax withheld" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Seller</th>
                  <th>Tax</th>
                  <th>NTN</th>
                  <th>ATL</th>
                  <th>Rate</th>
                  <th>Parcels</th>
                  <th>COD collected</th>
                  <th>Tax withheld</th>
                </tr>
              </thead>
              <tbody>
                {(s.rows ?? []).map((x) => (
                  <tr key={`${String(x.seller_id)}-${String(x.rate_bps)}-${String(x.kind)}`}>
                    <td>{String(x.seller)}</td>
                    <td>{KIND[String(x.kind)] ?? String(x.kind)}</td>
                    <td className="rx-ltr">{x.ntn ? String(x.ntn) : "—"}</td>
                    <td>{String(x.atl)}</td>
                    <td>{Number(x.rate_bps) / 100}%</td>
                    <td>{String(x.parcels)}</td>
                    <td>{rs(Number(x.gross_minor))}</td>
                    <td>
                      <strong>{rs(Number(x.withheld_minor))}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Withheld in this period: <strong>{rs(Number(s.total_withheld_minor ?? 0))}</strong> ·
            Still to deposit with FBR (all time):{" "}
            <strong>{rs(Number(s.payable_balance_minor ?? 0))}</strong>
          </p>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Deposits with FBR
          </h2>
          <ul className="rx-crates__list">
            {Object.entries(s.by_kind ?? {}).map(([k, v]) => (
              <li key={k}>
                {KIND[k] ?? k}: withheld in this period {rs(Number(v.withheld_minor))} · still to
                deposit <strong>{rs(Number(v.outstanding_minor))}</strong>
              </li>
            ))}
          </ul>
          <form action={recordDeposit} className="rx-kyc__form">
            <input type="hidden" name="q" value={keep} />
            <select name="kind" className="rx-input rx-select" aria-label="Tax">
              <option value="income_tax">{KIND.income_tax}</option>
              <option value="sales_tax">{KIND.sales_tax}</option>
            </select>
            <input
              className="rx-input rx-ltr"
              type="date"
              name="pfrom"
              defaultValue={from}
              aria-label="Period from"
            />
            <input
              className="rx-input rx-ltr"
              type="date"
              name="pto"
              defaultValue={to}
              aria-label="Period to"
            />
            <input className="rx-input rx-ltr" name="cpr" placeholder="CPR number" required />
            <input
              className="rx-input rx-ltr"
              name="amount"
              inputMode="numeric"
              placeholder="Amount, Rs"
              required
            />
            <input
              className="rx-input rx-ltr"
              type="date"
              name="on"
              aria-label="Deposited on"
              required
            />
            <button type="submit" className="rx-btn rx-btn--primary">
              Record deposit
            </button>
          </form>
          <ul className="rx-crates__list" style={{ marginTop: 12 }}>
            {((deposits ?? []) as Record<string, unknown>[]).map((d) => (
              <li key={String(d.id)} className="rx-crates__crate">
                {KIND[String(d.kind)]} · {String(d.period_from)} to {String(d.period_to)} · CPR{" "}
                <span className="rx-ltr">{String(d.cpr_number)}</span> ·{" "}
                {rs(Number(d.amount_minor))} · paid {String(d.deposited_on)} ·{" "}
                <span className="rx-chip">{String(d.status)}</span>
                {d.status === "PENDING" ? (
                  <form action={approveDeposit} style={{ display: "inline", marginInlineStart: 8 }}>
                    <input type="hidden" name="id" value={String(d.id)} />
                    <input type="hidden" name="q" value={keep} />
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      Approve
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Sellers&apos; tax status
          </h2>
          <p className="rx-field__hint">
            Check each seller on FBR&apos;s Active Taxpayers List (fbr.gov.pk). Unknown is charged
            the higher rate.
          </p>
          <ul className="rx-crates__list">
            {((sellers ?? []) as Record<string, unknown>[]).map((x) => (
              <li key={String(x.id)} className="rx-crates__crate">
                <form action={saveTaxStatus} className="rx-crates__receive">
                  <input type="hidden" name="seller" value={String(x.id)} />
                  <input type="hidden" name="q" value={keep} />
                  <strong style={{ minWidth: 160 }}>{String(x.business_name)}</strong>
                  <input
                    className="rx-input rx-ltr"
                    name="ntn"
                    defaultValue={x.ntn ? String(x.ntn) : ""}
                    placeholder="NTN"
                    aria-label="NTN"
                  />
                  <select
                    className="rx-input rx-select"
                    name="atl"
                    defaultValue={String(x.atl_status)}
                    aria-label="ATL"
                  >
                    <option value="ACTIVE">On ATL (income tax 2%)</option>
                    <option value="NOT_ACTIVE">Not on ATL (income tax 4%)</option>
                    <option value="UNKNOWN">Not checked (income tax 4%)</option>
                  </select>
                  <button type="submit" className="rx-btn rx-btn--secondary">
                    Save
                  </button>
                  {x.atl_checked_at ? (
                    <span className="rx-field__hint">
                      checked {String(x.atl_checked_at).slice(0, 10)}
                    </span>
                  ) : null}
                </form>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
