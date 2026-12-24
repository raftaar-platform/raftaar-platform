import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { pkTime } from "../../../lib/shared/format";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Delivery ratings", robots: { index: false } };
export const dynamic = "force-dynamic";

interface RiderRow {
  rider_id: string;
  name: string;
  ratings: number;
  average: number | null;
  low: number;
  last_rated: string;
}
interface LowRow {
  rated_at: string;
  stars: number;
  comment: string | null;
  awb: string;
  rider: string | null;
}

/** Ops: buyers' ratings per rider and the latest 1–2 star ratings to follow up (T-538). */
export default async function AdminRatings() {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/ratings");
  const { data, error } = await supabase.rpc("rider_ratings_report");
  const report = (data ?? { riders: [], low: [] }) as { riders: RiderRow[]; low: LowRow[] };

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <p>
          <Link href="/admin">← Admin</Link>
        </p>
        <h1 className="rx-h2">Delivery ratings</h1>
        <p className="rx-muted">
          Buyers rate each delivery from a link we email them. A rider&apos;s average counts from 10
          ratings. Call the buyer for 1–2 star ratings and coach the rider.
        </p>
        {error ? (
          <Banner tone="warning">Only admins and hub managers can see ratings.</Banner>
        ) : null}

        <h2 className="rx-h3">Needs follow-up (1–2 stars, last 30 days)</h2>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Parcel</th>
                <th>Rider</th>
                <th>Stars</th>
                <th>Comment</th>
              </tr>
            </thead>
            <tbody>
              {report.low.length === 0 ? (
                <EmptyRow cols={5} text="No low ratings. Good work." />
              ) : null}
              {report.low.map((l) => (
                <tr key={`${l.awb}-${l.rated_at}`}>
                  <td data-label="When">{pkTime(l.rated_at)}</td>
                  <td data-label="Parcel" className="rx-ltr">
                    <Link href={`/track?awb=${l.awb}`}>{l.awb}</Link>
                  </td>
                  <td data-label="Rider">{l.rider ?? "—"}</td>
                  <td data-label="Stars">{"★".repeat(l.stars)}</td>
                  <td data-label="Comment">
                    {l.comment && /[\u0600-\u06FF]/.test(l.comment) ? (
                      <span className="rx-urdu" lang="ur" dir="rtl">
                        {l.comment}
                      </span>
                    ) : (
                      (l.comment ?? "—")
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="rx-h3">Riders</h2>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Rider</th>
                <th>Ratings</th>
                <th>Average</th>
                <th>1–2 stars</th>
                <th>Last rated</th>
              </tr>
            </thead>
            <tbody>
              {report.riders.length === 0 ? <EmptyRow cols={5} text="No ratings yet." /> : null}
              {report.riders.map((r) => (
                <tr key={r.rider_id}>
                  <td data-label="Rider">{r.name}</td>
                  <td data-label="Ratings">{r.ratings}</td>
                  <td data-label="Average">
                    {typeof r.average === "number"
                      ? `★ ${r.average.toFixed(1)}`
                      : "from 10 ratings"}
                  </td>
                  <td data-label="1–2 stars">{r.low}</td>
                  <td data-label="Last rated">{pkTime(r.last_rated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
