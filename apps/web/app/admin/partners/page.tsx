import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { reviewPartner } from "./actions";

export const metadata: Metadata = { title: "Partner applications", robots: { index: false } };

interface Row {
  id: string;
  ref: string;
  kind: "outlet" | "hub";
  status: string;
  business: string;
  contact: string;
  phone: string;
  email: string | null;
  city: string;
  address: string;
  cnic_last4: string;
  area_sqft: number | null;
  staff_count: number | null;
  note: string | null;
  created_at: string;
  reason: string | null;
  node_code: string | null;
}

const MESSAGES: Record<string, string> = {
  approved: "Approved. The node is live and the applicant can sign in to the counter / hub desk.",
  rejected: "Rejected. The applicant sees the reason and can apply again.",
  REASON_REQUIRED: "Write a reason (at least 5 characters) to reject.",
  BAD_NODE_CODE: "Code must look like ISB-OUT-03 or MUX-HUB-02.",
  NODE_CODE_TAKEN: "That code is already used. Pick the next number.",
  CODE_MUST_BE_AFTER_EXISTING_HUB:
    "A partner hub's code must come after the city's main hub (e.g. ISB-HUB-02), so deliveries do not move.",
  NO_HUB_IN_CITY: "This city has no hub yet; an outlet needs a hub to send parcels to.",
  NOT_YOUR_OWN: "You cannot approve your own application.",
  ADMIN_ONLY: "Only admins can review partners.",
  bad_request: "Something was missing. Please try again.",
  failed: "Could not save. Refresh and try again.",
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** Outlet and hub partner applications (T-127 / T-128). Terms: ADR 0015. */
export default async function PartnerQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/partners");
  const { data, error } = await supabase.rpc("partner_application_queue");
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const sp = await searchParams;
  const key = one(sp.ok) || one(sp.error);
  const msg = MESSAGES[key];
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <p style={{ margin: 0 }}>
          <Link href="/admin">← Admin home</Link>
        </p>
        <h1 className="rx-h2">Partner applications</h1>
        <p className="rx-lead">
          Outlets and hubs. Call the applicant and visit the site before approving. Approval creates
          the node and their staff login. Terms: ADR 0015.
        </p>
        {error ? <Banner tone="danger">{MESSAGES.ADMIN_ONLY}</Banner> : null}
        {msg ? (
          <Banner tone={one(sp.error) ? "danger" : "success"}>
            {msg} {one(sp.ref)} {one(sp.code)}
          </Banner>
        ) : null}
        {rows.length === 0 && !error ? <p>No applications.</p> : null}
        {rows.map((r) => (
          <section key={r.id} className="rx-card" style={{ marginTop: 16 }}>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {r.ref} · {r.kind === "outlet" ? "Outlet" : "Hub"} · {r.business} · {r.city} ·{" "}
              {r.status}
              {r.node_code ? ` · ${r.node_code}` : ""}
            </h2>
            <p>
              {r.contact} ·{" "}
              <span className="rx-ltr" dir="ltr">
                {r.phone}
              </span>{" "}
              · {r.email ?? "—"} · CNIC …{r.cnic_last4}
            </p>
            <p>{r.address}</p>
            {r.kind === "hub" ? (
              <p>
                {r.area_sqft} sq ft · {r.staff_count} staff
              </p>
            ) : null}
            {r.note ? <p className="rx-field__hint">{r.note}</p> : null}
            {r.reason ? <p className="rx-field__hint">Reason: {r.reason}</p> : null}
            {r.status === "PENDING" ? (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <form action={reviewPartner} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="decision" value="approve" />
                  <input
                    name="code"
                    className="rx-input rx-ltr"
                    dir="ltr"
                    placeholder={r.kind === "outlet" ? "ISB-OUT-03" : "ISB-HUB-02"}
                    pattern="[A-Za-z]{2,4}-[A-Za-z]{2,4}-[0-9]{2}"
                    required
                  />
                  <button className="rx-btn rx-btn--primary" type="submit">
                    Approve and create {r.kind}
                  </button>
                </form>
                <form action={reviewPartner} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <input
                    name="reason"
                    className="rx-input"
                    placeholder="Reason (shown to applicant)"
                    minLength={5}
                    maxLength={300}
                    required
                  />
                  <button className="rx-btn rx-btn--secondary" type="submit">
                    Reject
                  </button>
                </form>
              </div>
            ) : null}
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
