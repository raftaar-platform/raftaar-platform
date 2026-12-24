import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";

import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { approveStatement, createStatement, payStatement, recoverShort } from "./actions";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Partner settlement", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const arr = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const MSG: Record<string, string> = {
  ok: "Saved.",
  MAKER_CHECKER:
    "Three-person rule: the maker, the approver and the payer must be different people.",
  MONTH_NOT_OVER: "A statement can be made only after the month ends.",
  MORE_THAN_OWED: "The payout is more than the partner is owed now.",
  NOTHING_OWED: "Nothing is owed to this partner.",
  NOT_APPROVED: "Approve the statement first.",
  NOT_A_PARTNER_NODE: "This node is not run by a partner.",
  NOT_A_PENDING_SHORTAGE: "This shortage is already settled.",
  NOT_DRAFT: "This statement is no longer a draft.",
  NOT_FOUND: "Not found.",
  PROOF_REQUIRED:
    "Enter the bank transaction ID (4-40 letters or digits) and the partner account's last 4.",
  FINANCE_ONLY: "Finance only.",
  failed: "Could not save. Try again.",
};

/** Franchise settlement (T-143, ADR 0016): what each partner earned, shortages, statements and payouts. */
export default async function SettlementsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/settlements");
  const { data, error } = await supabase.rpc("partner_settlement_overview");
  if (error) notFound();
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const lastMonth = (() => {
    const d = new Date(Date.now() + 5 * 3600_000);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
  })();

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Partner settlement</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Commission is earned per parcel (12% of the
          outlet booking fee before tax, Rs 20 per COD hand-over at the outlet, Rs 15 per parcel
          received at a partner hub). Day-close shortages can be recovered from it. One person makes
          the monthly statement, a second approves, a third pays.
        </p>
        {MSG[r] ? <Banner tone={r === "ok" ? "success" : "danger"}>{MSG[r]}</Banner> : null}
        {arr(data).length === 0 ? (
          <p className="rx-field__hint">No partner outlets or hubs yet.</p>
        ) : null}
        {arr(data).map((n) => (
          <section key={txt(n.node_id)} className="rx-card" style={{ marginTop: 16 }}>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              <span className="rx-ltr">{txt(n.code)}</span> · {txt(n.name)} · {txt(n.city)}
            </h2>
            <p>
              Owed to partner <strong>{rs(Number(n.owed_minor) || 0)}</strong> · cash held{" "}
              {rs(Number(n.cash_held_minor) || 0)} · last close {txt(n.last_close) || "never"} ·
              last bank deposit {txt(n.last_deposit) || "never"}
            </p>

            {arr(n.shortages_pending).map((s) => (
              <form key={txt(s.id)} action={recoverShort} className="rx-crates__receive">
                <input type="hidden" name="close" value={txt(s.id)} />
                <span className="rx-chip rx-chip--danger">
                  Short {txt(s.date)} · {rs(Number(s.amount_minor) || 0)}
                </span>{" "}
                {txt(s.reason)}
                <input
                  className="rx-input"
                  name="note"
                  placeholder="Note (optional)"
                  maxLength={300}
                />
                <button type="submit" className="rx-btn rx-btn--secondary">
                  Recover from commission
                </button>
              </form>
            ))}

            <ul>
              {arr(n.payouts).map((p) => (
                <li key={txt(p.id)}>
                  {txt(p.month).slice(0, 7)} · {rs(Number(p.amount_minor) || 0)} · {txt(p.status)}
                  {p.status === "DRAFT" ? (
                    <form
                      action={approveStatement}
                      style={{ display: "inline", marginInlineStart: 8 }}
                    >
                      <input type="hidden" name="id" value={txt(p.id)} />
                      <button type="submit" className="rx-btn rx-btn--secondary">
                        Approve
                      </button>
                    </form>
                  ) : p.status === "APPROVED" ? (
                    <form action={payStatement} className="rx-crates__receive">
                      <input type="hidden" name="id" value={txt(p.id)} />
                      <input
                        className="rx-input rx-ltr"
                        dir="ltr"
                        name="txn"
                        placeholder="Bank transaction ID"
                        required
                      />
                      <input
                        className="rx-input rx-ltr"
                        dir="ltr"
                        name="last4"
                        placeholder="Partner account last 4"
                        maxLength={4}
                        required
                      />
                      <button type="submit" className="rx-btn rx-btn--primary">
                        Mark paid
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>

            <form action={createStatement} className="rx-crates__receive">
              <input type="hidden" name="node" value={txt(n.node_id)} />
              <label className="rx-field">
                <span className="rx-field__label">Month</span>
                <input
                  className="rx-input rx-ltr"
                  type="month"
                  name="month"
                  defaultValue={lastMonth}
                  max={lastMonth}
                />
              </label>
              <button type="submit" className="rx-btn rx-btn--secondary">
                Make statement
              </button>
            </form>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
