import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { APPLY_TEXT, isDocKind } from "../../../lib/public/rider-apply";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { activateRider, reviewRiderDoc } from "./actions";

export const metadata: Metadata = { title: "Rider applications", robots: { index: false } };

interface QueueDoc {
  id: string;
  kind: string;
  status: string;
  file_path: string;
  expires_on: string | null;
  reason: string | null;
}
interface QueueRow {
  rider_id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  vehicle: string;
  city: string;
  applied_at: string;
  documents: QueueDoc[];
}

const MESSAGES: Record<string, string> = {
  verified: "Document verified.",
  rejected: "Document rejected; the rider sees the reason and can upload again.",
  active: "Rider is active and can take jobs.",
  reason: "Write a reason (at least 5 characters) to reject.",
  docs: "Every required document must be verified first.",
  not_reviewer: "Only admins or the hub manager of the rider's hub can review.",
  bad_request: "Something was missing. Please try again.",
  failed: "Could not save. Refresh and try again.",
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
const docName = (k: string) => (isDocKind(k) ? APPLY_TEXT.en.docs[k] : k);

/** Rider application queue (T-126): view documents, verify or reject, then activate. */
export default async function RiderQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/riders");
  const { data } = await supabase.rpc("rider_review_queue");
  const rows = (Array.isArray(data) ? data : []) as QueueRow[];
  // Short-lived signed links (10 minutes); the bucket stays private.
  const urls = new Map<string, string>();
  for (const r of rows) {
    for (const d of r.documents) {
      const { data: s } = await supabase.storage
        .from("rider-docs")
        .createSignedUrl(d.file_path, 600);
      if (s?.signedUrl) urls.set(d.id, s.signedUrl);
    }
  }
  const sp = await searchParams;
  const msg = MESSAGES[one(sp.ok) || one(sp.error)];

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <p style={{ margin: 0 }}>
          <Link href="/admin">← Admin home</Link>
        </p>
        <h1 className="rx-h2">Rider applications</h1>
        <p className="rx-lead">
          Oldest first. Open each document, verify or reject with a reason, then activate.
        </p>
        {msg ? <Banner tone={one(sp.error) ? "danger" : "success"}>{msg}</Banner> : null}
        {rows.length === 0 ? <p>No applications waiting.</p> : null}
        {rows.map((r) => {
          const allVerified =
            r.documents.length > 0 && r.documents.every((d) => d.status === "VERIFIED");
          return (
            <section key={r.rider_id} className="rx-card" style={{ marginTop: 16 }}>
              <h2 className="rx-h3" style={{ marginTop: 0 }}>
                {r.name ?? "—"} · {r.city} · {r.vehicle}
              </h2>
              <p className="rx-field__hint">
                <span className="rx-ltr" dir="ltr">
                  {r.phone ?? "—"}
                </span>{" "}
                · {r.email ?? "—"} · applied {new Date(r.applied_at).toLocaleDateString("en-PK")}
              </p>
              {r.documents.map((d) => (
                <div key={d.id} className="rx-card" style={{ marginTop: 8, boxShadow: "none" }}>
                  <strong>{docName(d.kind)}</strong> · {d.status}
                  {d.expires_on ? ` · expires ${d.expires_on}` : ""}
                  {urls.get(d.id) ? (
                    <>
                      {" "}
                      ·{" "}
                      <a href={urls.get(d.id)} target="_blank" rel="noopener noreferrer">
                        Open
                      </a>
                    </>
                  ) : null}
                  {d.status === "PENDING" ? (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                      <form action={reviewRiderDoc}>
                        <input type="hidden" name="doc" value={d.id} />
                        <input type="hidden" name="decision" value="approve" />
                        <button className="rx-btn rx-btn--primary" type="submit">
                          Verify
                        </button>
                      </form>
                      <form
                        action={reviewRiderDoc}
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        <input type="hidden" name="doc" value={d.id} />
                        <input type="hidden" name="decision" value="reject" />
                        <input
                          name="reason"
                          className="rx-input"
                          placeholder="Reason (shown to rider)"
                          minLength={5}
                          maxLength={200}
                          required
                        />
                        <button className="rx-btn rx-btn--secondary" type="submit">
                          Reject
                        </button>
                      </form>
                    </div>
                  ) : null}
                </div>
              ))}
              <form action={activateRider} style={{ marginTop: 12 }}>
                <input type="hidden" name="rider" value={r.rider_id} />
                <button className="rx-btn rx-btn--primary" type="submit" disabled={!allVerified}>
                  Activate rider
                </button>
              </form>
            </section>
          );
        })}
      </main>
      <SiteFooter />
    </>
  );
}
