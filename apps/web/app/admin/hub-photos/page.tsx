import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { pkTime } from "../../../lib/shared/format";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Hub photos", robots: { index: false } };
export const dynamic = "force-dynamic";

interface FeedRow {
  id: number;
  path: string;
  node_code: string;
  subject: "incident" | "count";
  label: string;
  ref: string;
  taken_by: string | null;
  created_at: string;
}

const LABEL: Record<string, string> = {
  SEAL_MISMATCH: "Seal did not match",
  MISSING_PARCEL: "Parcel missing from crate",
  EXTRA_PARCEL: "Parcel not on this crate",
  "COUNT OPEN": "Stock count (open)",
  "COUNT CLOSED": "Stock count",
};

/** Finance and admins: photos hub staff attached to incidents and stock counts (T-546). */
export default async function AdminHubPhotos() {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/hub-photos");
  const { data, error } = await supabase.rpc("hub_photo_feed", { p_days: 14 });
  const rows = (data ?? []) as FeedRow[];
  const { data: signed } = rows.length
    ? await supabase.storage.from("hub-photos").createSignedUrls(
        rows.map((r) => r.path),
        600,
      )
    : { data: [] };
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <p>
          <Link href="/admin">← Admin</Link>
        </p>
        <h1 className="rx-h2">Hub photos</h1>
        <p className="rx-muted">
          Photos hub staff took for incidents and stock counts in the last 14 days. Tap a photo to
          open it full size. Links expire after 10 minutes; reload the page for new ones.
        </p>
        {error ? <Banner tone="warning">Only finance and admins can see hub photos.</Banner> : null}
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th>When</th>
                <th>Hub</th>
                <th>For</th>
                <th>Details</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <EmptyRow cols={6} text="No hub photos in the last 14 days." />
              ) : null}
              {rows.map((r) => {
                const url = urls.get(r.path);
                return (
                  <tr key={r.id}>
                    <td data-label="Photo">
                      {url ? (
                        <a href={url} target="_blank" rel="noreferrer">
                          <img
                            src={url}
                            alt={`Photo for ${LABEL[r.label] ?? r.label}`}
                            width={72}
                            height={72}
                            style={{ objectFit: "cover", borderRadius: 10 }}
                            loading="lazy"
                          />
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="When">{pkTime(r.created_at)}</td>
                    <td data-label="Hub" className="rx-ltr">
                      {r.node_code}
                    </td>
                    <td data-label="For">{LABEL[r.label] ?? r.label}</td>
                    <td data-label="Details" className="rx-ltr">
                      {r.ref || "—"}
                    </td>
                    <td data-label="By">{r.taken_by ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
