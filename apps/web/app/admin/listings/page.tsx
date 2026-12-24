import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { pkTime, rs } from "../../../lib/shared/format";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { moderate } from "./actions";

export const metadata: Metadata = { title: "Marketplace listings", robots: { index: false } };
export const dynamic = "force-dynamic";

interface QueueRow {
  id: string;
  title_en: string;
  title_ur: string | null;
  description_en: string | null;
  description_ur: string | null;
  price_minor: number;
  compare_at_minor: number | null;
  return_days: number;
  submitted_at: string | null;
  seller_name: string;
  sku_code: string;
  sku_name: string;
  hub_code: string;
  category_en: string;
}

/** Admin: marketplace listings waiting for a check; approve or reject with a reason (T-560). */
export default async function AdminListings({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/listings");
  const { data, error } = await supabase.rpc("market_listing_queue", { p_status: "review" });
  const rows = (data ?? []) as QueueRow[];
  const msg = typeof sp.msg === "string" ? sp.msg : null;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <p>
          <Link href="/admin">← Admin</Link>
        </p>
        <h1 className="rx-h2">Marketplace listings to check</h1>
        <p className="rx-muted">
          Check the title, category, price and any &quot;was&quot; price before a listing goes live.
          Reject with a clear reason; the seller sees it and can fix the listing.
        </p>
        {msg ? <Banner tone={msg === "Saved." ? "success" : "warning"}>{msg}</Banner> : null}
        {error ? <Banner tone="warning">Only admins can check listings.</Banner> : null}
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Listing</th>
                <th>Seller</th>
                <th>Stock</th>
                <th>Price</th>
                <th>Sent</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <EmptyRow cols={6} text="No listings waiting. All checked." />
              ) : null}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="Listing">
                    <strong>{r.title_en}</strong>
                    {r.title_ur ? (
                      <span className="rx-urdu" lang="ur" dir="rtl" style={{ display: "block" }}>
                        {r.title_ur}
                      </span>
                    ) : null}
                    <small style={{ display: "block" }}>
                      {r.category_en} · {r.return_days} return days
                    </small>
                    {r.description_en ? (
                      <small style={{ display: "block" }}>{r.description_en}</small>
                    ) : null}
                  </td>
                  <td data-label="Seller">{r.seller_name}</td>
                  <td data-label="Stock" className="rx-ltr">
                    {r.sku_code} · {r.hub_code}
                  </td>
                  <td data-label="Price">
                    {rs(r.price_minor)}
                    {r.compare_at_minor ? (
                      <small style={{ display: "block" }}>was {rs(r.compare_at_minor)}</small>
                    ) : null}
                  </td>
                  <td data-label="Sent">{r.submitted_at ? pkTime(r.submitted_at) : "—"}</td>
                  <td data-label="Decision">
                    <form action={moderate} style={{ display: "grid", gap: 8 }}>
                      <input type="hidden" name="listing" value={r.id} />
                      <label className="rx-field__label" htmlFor={`reason-${r.id}`}>
                        Reason (to reject)
                      </label>
                      <input
                        id={`reason-${r.id}`}
                        name="reason"
                        className="rx-input"
                        maxLength={500}
                      />
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="submit"
                          name="decision"
                          value="approve"
                          className="rx-btn rx-btn--primary rx-btn--sm"
                        >
                          Approve
                        </button>
                        <button
                          type="submit"
                          name="decision"
                          value="reject"
                          className="rx-btn rx-btn--secondary rx-btn--sm"
                        >
                          Reject
                        </button>
                      </div>
                    </form>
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
