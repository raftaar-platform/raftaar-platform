import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { Banner } from "../../../components/ui/Feedback";
import { pkTime } from "../../../lib/shared/format";
import { hoursText, radiusText } from "../../../lib/public/walker-apply";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { reviewWalker } from "./actions";

export const metadata: Metadata = { title: "Walking couriers", robots: { index: false } };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reject_reason: string | null;
  full_name: string;
  phone: string | null;
  city: string;
  area: string;
  radius_m: number;
  days: number[];
  from_hour: number;
  to_hour: number;
  pinned: boolean;
  cnic_last4: string;
  created_at: string;
}

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MSG: Record<string, string> = {
  approved: "Approved. They now have the walker role at their city's delivery hub or outlet.",
  rejected: "Rejected. The applicant sees your reason and can apply again.",
  reason: "Write a reason of at least 5 characters to reject.",
  own: "You cannot review your own application.",
  decided: "This application was already decided.",
  admin_only: "Only admins can review walking couriers.",
  failed: "Could not save. Try again.",
};

/** T-577 slice 1: review nearby residents who applied to deliver on foot. */
export default async function AdminWalkers({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly ok?: string; readonly error?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/walkers");
  const { data, error } = await supabase.rpc("walker_review_queue");
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const pending = rows.filter((r) => r.status === "PENDING");
  const decided = rows.filter((r) => r.status !== "PENDING");

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <p>
          <Link href="/admin">← Admin</Link>
        </p>
        <h1 className="rx-h2">Walking couriers</h1>
        <p className="rx-muted">
          Nearby residents who deliver small local orders on foot (up to 5 kg, within their walking
          radius). Check the CNIC last 4 digits when they visit, then approve. Job offers and
          earnings come in later slices; earnings need a founder decision first.
        </p>
        {error ? <Banner tone="warning">{MSG.admin_only}</Banner> : null}
        {sp.ok && MSG[sp.ok] ? <Banner tone="success">{MSG[sp.ok]}</Banner> : null}
        {sp.error && MSG[sp.error] ? <Banner tone="danger">{MSG[sp.error]}</Banner> : null}

        <h2 className="rx-h3">Waiting for review</h2>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Applied</th>
                <th>Name</th>
                <th>Mobile</th>
                <th>Area</th>
                <th>Radius</th>
                <th>Days and hours</th>
                <th>CNIC</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {pending.length === 0 ? <EmptyRow cols={8} text="No applications waiting." /> : null}
              {pending.map((r) => (
                <tr key={r.id}>
                  <td data-label="Applied">{pkTime(r.created_at)}</td>
                  <td data-label="Name" dir="auto">
                    {r.full_name}
                  </td>
                  <td data-label="Mobile" className="rx-ltr">
                    {r.phone ?? "—"}
                  </td>
                  <td data-label="Area" dir="auto">
                    {r.area}, {r.city}
                    {r.pinned ? " · pin" : ""}
                  </td>
                  <td data-label="Radius">{radiusText("en", r.radius_m)}</td>
                  <td data-label="Days and hours">
                    {r.days.map((d) => DAY[d]).join(", ")} · {hoursText(r.from_hour, r.to_hour)}
                  </td>
                  <td data-label="CNIC" className="rx-ltr">
                    •••• {r.cnic_last4}
                  </td>
                  <td data-label="Decision">
                    <form action={reviewWalker} className="rx-admin__cancel">
                      <input type="hidden" name="application" value={r.id} />
                      <button
                        type="submit"
                        name="decision"
                        value="approve"
                        className="rx-btn rx-btn--primary rx-btn--sm"
                      >
                        Approve
                      </button>
                      <input
                        name="reason"
                        className="rx-input"
                        aria-label="Reason to reject"
                        placeholder="Reason to reject"
                        maxLength={500}
                      />
                      <button
                        type="submit"
                        name="decision"
                        value="reject"
                        className="rx-btn rx-btn--secondary rx-btn--sm"
                      >
                        Reject
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="rx-h3">Decided</h2>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Area</th>
                <th>Status</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {decided.length === 0 ? <EmptyRow cols={4} text="Nothing decided yet." /> : null}
              {decided.map((r) => (
                <tr key={r.id}>
                  <td data-label="Name" dir="auto">
                    {r.full_name}
                  </td>
                  <td data-label="Area" dir="auto">
                    {r.area}, {r.city}
                  </td>
                  <td data-label="Status">{r.status === "APPROVED" ? "Approved" : "Rejected"}</td>
                  <td data-label="Reason" dir="auto">
                    {r.reject_reason ?? "—"}
                  </td>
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
