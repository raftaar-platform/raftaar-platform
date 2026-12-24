import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BankDesk, type OpenDeposit, type OpenLine } from "../../../components/admin/BankDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";

import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Bank matching", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const arr = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);

/** Finance: bank and Raast matching, open shorts and missing day closes (T-139, FL-19). */
export default async function BankPage() {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/bank");
  const { data, error } = await supabase.rpc("bank_match_overview");
  if (error) notFound();
  const o = (data ?? {}) as Row;
  const deposits: OpenDeposit[] = arr(o.deposits).map((d) => ({
    id: String(d.id),
    node: String(d.node),
    amountMinor: Number(d.amount_minor),
    slip: String(d.slip),
    on: String(d.on),
    ageDays: Number(d.age_days),
    late: d.late === true,
    hasPhoto: d.has_photo === true,
  }));
  const lines: OpenLine[] = arr(o.lines).map((l) => ({
    id: String(l.id),
    channel: String(l.channel),
    on: String(l.on),
    amountMinor: Number(l.amount_minor),
    reference: String(l.reference),
  }));
  const shorts = arr(o.shorts);
  const missing = arr(o.missing_closes);

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Bank matching and day close</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · {Number(o.matched_count ?? 0)} bank lines
          matched so far
        </p>
        <section className="rx-card" aria-labelledby="close-h">
          <h2 id="close-h" className="rx-h3" style={{ marginTop: 0 }}>
            Day close watch
          </h2>
          {missing.length === 0 && shorts.length === 0 ? (
            <p className="rx-field__hint">
              Every node holding cash closed yesterday, and no shorts are open.
            </p>
          ) : null}
          <ul className="rx-crates__list">
            {missing.map((m) => (
              <li key={`m-${String(m.node)}`} className="rx-crates__crate">
                <span className="rx-chip rx-chip--danger">No close yesterday</span> {String(m.node)}{" "}
                holds {rs(Number(m.cash_minor))}
              </li>
            ))}
            {shorts.map((s) => (
              <li key={`s-${String(s.node)}-${String(s.on)}`} className="rx-crates__crate">
                <span className="rx-chip rx-chip--danger">Short open</span> {String(s.node)} ·{" "}
                {String(s.on)} · {rs(Number(s.short_minor))} · {String(s.reason ?? "")}
              </li>
            ))}
          </ul>
        </section>
        <BankDesk deposits={deposits} lines={lines} />
      </main>
      <SiteFooter />
    </>
  );
}
