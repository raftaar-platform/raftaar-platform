import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { sendTestAlert } from "./actions";

export const metadata: Metadata = { title: "System health", robots: { index: false } };
export const dynamic = "force-dynamic";

const MSG: Record<string, string> = {
  ok: "Test alert sent. Every admin gets an email within a few minutes; it clears by itself on the next check.",
  already_open: "A test alert is already open; it clears on the next check (within 5 minutes).",
  failed: "Could not send the test alert.",
};
const pk = (iso: unknown) =>
  typeof iso === "string"
    ? new Date(iso).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })
    : "-";

/** Service checks, alerts and app errors (T-150). */
export default async function HealthPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/health");
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const [{ data: checks, error }, { data: alerts }, { data: errors }] = await Promise.all([
    supabase.rpc("admin_health"),
    supabase
      .from("system_alerts")
      .select("id, label, value, threshold, opened_at, resolved_at")
      .order("opened_at", { ascending: false })
      .limit(20),
    supabase
      .from("app_errors")
      .select("id, source, path, message, digest, occurrences, last_seen")
      .order("last_seen", { ascending: false })
      .limit(30),
  ]);
  if (error) notFound();
  type Row = Record<string, unknown>;
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">System health</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Checked every 5 minutes; admins are emailed
          when a check fails and when it recovers. Public view:{" "}
          <Link href="/status?lang=en">/status</Link> · uptime probe{" "}
          <Link href="/api/health">/api/health</Link>.
        </p>
        {MSG[r] ? <Banner tone={r === "failed" ? "danger" : "success"}>{MSG[r]}</Banner> : null}

        <section className="rx-card">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Checks
          </h2>
          <div className="rx-rate-table" role="region" aria-label="Checks" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Now</th>
                  <th>Limit</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {((checks ?? []) as Row[]).map((c) => (
                  <tr key={String(c.check_name)}>
                    <td>{String(c.label)}</td>
                    <td>{String(c.value)}</td>
                    <td>{String(c.threshold)}</td>
                    <td>{c.ok ? "🟢 OK" : "🔴 Alert"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form action={sendTestAlert} style={{ marginTop: 12 }}>
            <button type="submit" className="rx-btn rx-btn--secondary">
              Send a test alert
            </button>
          </form>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Recent alerts
          </h2>
          <ul className="rx-crates__list">
            {((alerts ?? []) as Row[]).map((a) => (
              <li key={String(a.id)} className="rx-crates__crate">
                {a.resolved_at ? "✅" : "🔴"} {String(a.label)} · {String(a.value)} (limit{" "}
                {String(a.threshold)}) · opened {pk(a.opened_at)}
                {a.resolved_at ? ` · cleared ${pk(a.resolved_at)}` : ""}
              </li>
            ))}
          </ul>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            App errors
          </h2>
          <ul className="rx-crates__list">
            {((errors ?? []) as Row[]).map((e) => (
              <li key={String(e.id)} className="rx-crates__crate">
                <strong>{String(e.path)}</strong> · {String(e.message)} · {String(e.source)} · ×
                {String(e.occurrences)} · last {pk(e.last_seen)}
                {e.digest ? (
                  <span className="rx-field__hint rx-ltr"> · ref {String(e.digest)}</span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="rx-field__hint">
            The ref matches the server log entry in Cloudflare (Workers → raftaar-web → Logs).
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
