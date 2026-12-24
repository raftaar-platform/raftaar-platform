import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Audit log", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
type Row = Record<string, unknown>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Audit log viewer (T-146, FL-26): admins search the append-only log; nothing here can change it. */
export default async function AuditPage({ searchParams }: { readonly searchParams: Promise<SP> }) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/audit");
  const sp = await searchParams;
  const f = {
    type: one(sp.type),
    id: one(sp.id),
    action: one(sp.action),
    actor: one(sp.actor),
    from: one(sp.from),
    to: one(sp.to),
  };
  const { data, error } = await supabase.rpc("audit_search", {
    p_entity_type: f.type || null,
    p_entity_id: f.id || null,
    p_action: f.action || null,
    p_actor_email: f.actor || null,
    p_from: day(f.from),
    p_to: day(f.to),
    p_limit: 200,
  });
  if (error) notFound();
  const rows = (Array.isArray(data) ? data : []) as Row[];

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Audit log</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Every money, pricing, staff and network change
          is recorded here and can never be edited or deleted. Newest first, up to 200 rows.
        </p>
        <form method="get" className="rx-crates__receive">
          <input
            className="rx-input"
            name="type"
            placeholder="What (e.g. dispute, payout, node)"
            defaultValue={f.type}
          />
          <input
            className="rx-input rx-ltr"
            dir="ltr"
            name="id"
            placeholder="Record id"
            defaultValue={f.id}
          />
          <input
            className="rx-input"
            name="action"
            placeholder="Action contains"
            defaultValue={f.action}
          />
          <input
            className="rx-input rx-ltr"
            dir="ltr"
            name="actor"
            placeholder="By email"
            defaultValue={f.actor}
          />
          <input
            className="rx-input rx-ltr"
            type="date"
            name="from"
            defaultValue={f.from}
            aria-label="From"
          />
          <input
            className="rx-input rx-ltr"
            type="date"
            name="to"
            defaultValue={f.to}
            aria-label="To"
          />
          <button type="submit" className="rx-btn rx-btn--secondary">
            Search
          </button>
        </form>
        <div className="rx-rate-table" role="region" aria-label="Audit rows" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>When (PKT)</th>
                <th>Who</th>
                <th>Action</th>
                <th>What</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="rx-ltr">
                    {new Date(String(r.at)).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}
                  </td>
                  <td>{String(r.actor ?? "")}</td>
                  <td className="rx-ltr">{String(r.action ?? "")}</td>
                  <td className="rx-ltr">
                    <Link
                      href={`/admin/audit?type=${encodeURIComponent(String(r.entity_type))}&id=${encodeURIComponent(String(r.entity_id))}`}
                    >
                      {String(r.entity_type)} {String(r.entity_id).slice(0, 8)}
                    </Link>
                  </td>
                  <td className="rx-ltr">
                    <code style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>
                      {JSON.stringify(r.new ?? r.old ?? {}).slice(0, 300)}
                    </code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? <p className="rx-field__hint">Nothing found.</p> : null}
      </main>
      <SiteFooter />
    </>
  );
}
