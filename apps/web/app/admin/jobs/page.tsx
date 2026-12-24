import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { JOB_MESSAGES, parseJobsOverview, queueHealth } from "../../../lib/admin/jobs-admin";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { retryJob } from "./actions";

export const metadata: Metadata = { title: "Background jobs", robots: { index: false } };

const when = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString("en-PK", {
        day: "2-digit",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Karachi",
      })
    : "—";

/** Background jobs (T-070): queue health and the dead-letter list, with retry. Admins only. */
export default async function JobsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly msg?: string | string[] }>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/jobs");
  const { msg: m } = await searchParams;
  const msg = (typeof m === "string" ? m : "") as keyof typeof JOB_MESSAGES;
  const { data, error } = await supabase.rpc("admin_jobs_overview");
  const o = parseJobsOverview(error ? null : data);
  const health = queueHealth(o, new Date());

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 24 }}>
        <p>
          <Link href="/admin" className="rx-link">
            ← Admin
          </Link>
        </p>
        <h1 className="rx-h2">Background jobs</h1>
        <p className="rx-field__hint">
          Work that runs after something happens (for example sending a parcel update to a partner).
          A job that fails is retried automatically; after its last try it stops here and every
          admin is emailed. Fix the cause, then retry it. Every retry needs a reason and is audited.
        </p>
        {msg && JOB_MESSAGES[msg] ? (
          <Banner tone={msg === "retried" ? "success" : "danger"}>{JOB_MESSAGES[msg]}</Banner>
        ) : null}
        {error ? (
          <Banner tone="danger">Only admins with two-step sign-in can see background jobs.</Banner>
        ) : (
          <>
            <Banner tone={health === "ok" ? "success" : health === "late" ? "warning" : "danger"}>
              {health === "ok"
                ? "Queue is healthy."
                : health === "late"
                  ? "Jobs are waiting longer than 5 minutes. The worker may be stuck."
                  : `${o.counts.DEAD} job(s) need attention.`}
            </Banner>
            <div className="rx-grid" style={{ ["--rx-min" as string]: "140px", marginTop: 16 }}>
              {(["QUEUED", "RUNNING", "DONE", "DEAD"] as const).map((s) => (
                <div key={s} className="rx-stat">
                  <div className="rx-stat__label">{s.toLowerCase()}</div>
                  <div className="rx-stat__value">{o.counts[s]}</div>
                </div>
              ))}
            </div>
            <h2 className="rx-h3" style={{ marginTop: 24 }}>
              Dead-letter
            </h2>
            {o.dead.length === 0 ? (
              <p className="rx-field__hint">Nothing here.</p>
            ) : (
              <ul className="rx-jobs">
                {o.dead.map((d) => (
                  <li key={d.id} className="rx-card">
                    <p style={{ margin: 0 }}>
                      <strong>#{d.id}</strong> · {d.topic} · <code>{d.handler}</code>
                    </p>
                    <p className="rx-field__hint">
                      {d.attempts} tries · stopped {when(d.finishedAt)}
                    </p>
                    <pre className="rx-jobs__err">{d.lastError}</pre>
                    <form action={retryJob} className="rx-jobs__form">
                      <input type="hidden" name="job" value={d.id} />
                      <input
                        className="rx-input"
                        name="reason"
                        required
                        minLength={3}
                        maxLength={300}
                        placeholder="What was fixed?"
                        aria-label={`Reason to retry job ${d.id}`}
                      />
                      <button type="submit" className="rx-btn rx-btn--primary">
                        Retry
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
