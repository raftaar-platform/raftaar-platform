import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { Banner } from "../../../components/ui/Feedback";
import { pkTime } from "../../../lib/shared/format";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { reviewCommunityCarrier } from "./actions";

export const metadata: Metadata = { title: "Community carriers", robots: { index: false } };
export const dynamic = "force-dynamic";

interface Row {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reject_reason: string | null;
  full_name: string;
  phone: string | null;
  from_city: string;
  to_city: string;
  days: number[];
  mode: string;
  cnic_last4: string;
  created_at: string;
}

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MSG: Record<string, string> = {
  approved: "Approved. They now have the community carrier role at their start city's hub.",
  rejected: "Rejected. The applicant sees your reason and can apply again.",
  reason: "Write a reason of at least 5 characters to reject.",
  own: "You cannot review your own application.",
  decided: "This application was already decided.",
  admin_only: "Only admins can review community carriers.",
  failed: "Could not save. Try again.",
};

/** T-300 slice 1: review travellers who applied to carry parcels between cities. */
export default async function AdminCommunityCarriers({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly ok?: string; readonly error?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/community-carriers");
  const { data, error } = await supabase.rpc("community_carrier_review_queue");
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
        <h1 className="rx-h2">Community carriers</h1>
        <p className="rx-muted">
          Travellers who carry sealed parcels on their usual route. Check the CNIC last 4 digits
          when they visit the hub, then approve. Route offers and payouts come in later slices.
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
                <th>Route</th>
                <th>Days</th>
                <th>Travel</th>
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
                  <td data-label="Route">
                    {r.from_city} → {r.to_city}
                  </td>
                  <td data-label="Days">{r.days.map((d) => DAY[d]).join(", ")}</td>
                  <td data-label="Travel">{r.mode}</td>
                  <td data-label="CNIC" className="rx-ltr">
                    •••• {r.cnic_last4}
                  </td>
                  <td data-label="Decision">
                    <form action={reviewCommunityCarrier} className="rx-admin__cancel">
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
                <th>Route</th>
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
                  <td data-label="Route">
                    {r.from_city} → {r.to_city}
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
