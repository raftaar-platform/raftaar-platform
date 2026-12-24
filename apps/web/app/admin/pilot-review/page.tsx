import { PILOT_GATE, type PilotDayInput, pilotGate } from "@raftaar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { saveReview } from "./actions";

export const metadata: Metadata = { title: "Pilot daily review", robots: { index: false } };
export const dynamic = "force-dynamic";

interface Kpi {
  t1_payout: { on_time: number; paid: number };
  rto: { returned: number; outcomes: number };
  cash_variance: { abs_difference_minor: number; expected_minor: number };
}
interface Review {
  review_date: string;
  open_incidents: number;
  notes: string | null;
  actions: string | null;
}
const MSG: Record<string, [string, "success" | "danger"]> = {
  ok: ["Review saved.", "success"],
  date: ["Pick today or a day in the last 30 days.", "danger"],
  failed: ["Could not save. Admins only, with two-step sign-in.", "danger"],
};
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 1000) / 10}%` : "–");

/** Pakistan date `n` days before today, as YYYY-MM-DD. */
function pkDay(n: number): string {
  return new Date(Date.now() + 5 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
}

/** Pilot daily KPI and incident review, and the 14-day gate (T-203). */
export default async function PilotReviewPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pilot-review");
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const window = Array.from({ length: PILOT_GATE.windowDays }, (_, i) =>
    pkDay(PILOT_GATE.windowDays - i),
  );
  const kpis = await Promise.all(
    window.map((d) => supabase.rpc("kpi_summary", { p_from: d, p_to: d })),
  );
  if (kpis.some((k) => k.error)) notFound();
  const inputs: PilotDayInput[] = kpis.map((k, i) => {
    const v = k.data as Kpi;
    return {
      day: window[i] ?? "",
      t1OnTime: Number(v.t1_payout.on_time),
      t1Paid: Number(v.t1_payout.paid),
      rtoReturned: Number(v.rto.returned),
      rtoOutcomes: Number(v.rto.outcomes),
      cashAbsDiffMinor: Number(v.cash_variance.abs_difference_minor),
      cashExpectedMinor: Number(v.cash_variance.expected_minor),
    };
  });
  const gate = pilotGate(inputs);
  const [{ data: incidents }, { data: reviews }] = await Promise.all([
    supabase
      .from("incidents")
      .select("id, kind, severity, description, status, created_at")
      .neq("status", "CLOSED")
      .order("severity", { ascending: false })
      .limit(20),
    supabase
      .from("daily_reviews")
      .select("review_date, open_incidents, notes, actions")
      .order("review_date", { ascending: false })
      .limit(14),
  ]);
  const reviewed = new Set(((reviews ?? []) as Review[]).map((x) => x.review_date));
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Pilot daily review</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · <Link href="/admin/kpis">KPIs</Link> ·{" "}
          <Link href="/admin/go-live">Go-live</Link> · Runbook: docs/runbooks/pilot-daily-review.md
        </p>
        {MSG[r] ? <Banner tone={MSG[r][1]}>{MSG[r][0]}</Banner> : null}

        <h2 className="rx-h3">
          14-day gate {gate.passed ? "✅ passed" : "⛔ not yet"} · {gate.active} active days (need{" "}
          {PILOT_GATE.minActiveDays}) · {gate.failedDays} failed
        </h2>
        <p className="rx-field__hint">
          Each active day: T+1 payouts ≥ {PILOT_GATE.t1MinPercent}%, RTO under{" "}
          {PILOT_GATE.rtoMaxPercent}%, cash variance under {PILOT_GATE.varianceMaxPercent}%.
        </p>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>T+1</th>
                <th>RTO</th>
                <th>Cash variance</th>
                <th>Result</th>
                <th>Reviewed</th>
              </tr>
            </thead>
            <tbody>
              {gate.days.map((d, i) => {
                const x = inputs[i];
                if (!x) return null;
                return (
                  <tr key={d.day}>
                    <td>{d.day}</td>
                    <td>{pct(x.t1OnTime, x.t1Paid)}</td>
                    <td>
                      {pct(x.rtoReturned, x.rtoOutcomes)}{" "}
                      <span className="rx-field__hint">({x.rtoOutcomes})</span>
                    </td>
                    <td>
                      {x.cashExpectedMinor > 0
                        ? `${Math.round((x.cashAbsDiffMinor / x.cashExpectedMinor) * 10000) / 100}%`
                        : "–"}
                    </td>
                    <td>
                      {d.status === "idle"
                        ? "no deliveries"
                        : d.status === "pass"
                          ? "✅"
                          : `❌ ${d.failed.join(", ")}`}
                    </td>
                    <td>{reviewed.has(d.day) ? "✓" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <h2 className="rx-h3">Open incidents ({(incidents ?? []).length})</h2>
        <ul>
          {(incidents ?? []).map((n) => (
            <li key={n.id}>
              <strong>
                {n.kind} · severity {n.severity}
              </strong>{" "}
              · {n.status} · {String(n.created_at).slice(0, 10)} ·{" "}
              {String(n.description).slice(0, 140)}
            </li>
          ))}
          {(incidents ?? []).length === 0 ? <li>None open.</li> : null}
        </ul>

        <form
          action={saveReview}
          className="rx-card"
          style={{ display: "grid", gap: 8, maxWidth: 640 }}
        >
          <h2 className="rx-h3" style={{ margin: 0 }}>
            Record the review
          </h2>
          <input
            className="rx-input"
            type="date"
            name="day"
            defaultValue={pkDay(1)}
            aria-label="Day reviewed"
          />
          <textarea
            className="rx-input"
            name="notes"
            rows={3}
            maxLength={2000}
            placeholder="What we saw (KPIs, incidents)"
          />
          <textarea
            className="rx-input"
            name="actions"
            rows={3}
            maxLength={2000}
            placeholder="Actions, owner and by when"
          />
          <button type="submit" className="rx-btn">
            Save review
          </button>
        </form>

        <h2 className="rx-h3">Recent reviews</h2>
        <ul>
          {((reviews ?? []) as Review[]).map((v) => (
            <li key={v.review_date}>
              <strong>{v.review_date}</strong> · {v.open_incidents} open incidents
              {v.notes ? ` · ${v.notes}` : ""}
              {v.actions ? <span className="rx-field__hint"> · Actions: {v.actions}</span> : null}
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
