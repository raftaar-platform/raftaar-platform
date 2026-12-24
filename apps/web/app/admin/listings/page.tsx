import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { pkTime, rs } from "../../../lib/shared/format";
import { shopPhotoUrls } from "../../../lib/market/local-shop";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { moderate, moderateShop } from "./actions";

export const metadata: Metadata = { title: "Marketplace listings", robots: { index: false } };
export const dynamic = "force-dynamic";

interface QueueRow {
  id: string;
  title_en: string | null;
  title_ur: string | null;
  description_en: string | null;
  description_ur: string | null;
  price_minor: number;
  compare_at_minor: number | null;
  return_days: number;
  submitted_at: string | null;
  seller_name: string | null;
  sku_code: string | null;
  sku_name: string | null;
  hub_code: string | null;
  category_en: string | null;
  source: "fulfilment" | "shop";
  shop_name: string | null;
  shop_city: string | null;
  photo_paths: string[] | null;
}

interface ShopQueueRow {
  shop_id: string;
  name: string;
  city: string | null;
  area: string | null;
  hours: string | null;
  about: string | null;
  phone: string | null;
  photo_path: string | null;
  submitted_at: string | null;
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
  const { data: shopData } = await supabase.rpc("shop_profile_queue");
  const shops = (shopData ?? []) as ShopQueueRow[];
  const urls = await shopPhotoUrls(supabase, [
    ...rows.flatMap((r) => r.photo_paths ?? []),
    ...shops.flatMap((x) => (x.photo_path ? [x.photo_path] : [])),
  ]);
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
                    {(r.photo_paths ?? []).length > 0 ? (
                      <span style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 4 }}>
                        {(r.photo_paths ?? []).map((p) =>
                          urls.get(p) ? (
                            <a key={p} href={urls.get(p)} target="_blank" rel="noreferrer">
                              <img
                                src={urls.get(p)}
                                alt=""
                                width={64}
                                height={64}
                                style={{ objectFit: "cover", borderRadius: 8 }}
                              />
                            </a>
                          ) : null,
                        )}
                      </span>
                    ) : null}
                    {r.title_en ? <strong>{r.title_en}</strong> : null}
                    {r.title_ur ? (
                      <span className="rx-urdu" lang="ur" dir="rtl" style={{ display: "block" }}>
                        {r.title_ur}
                      </span>
                    ) : null}
                    <small style={{ display: "block" }}>
                      {r.category_en ?? "No category"}
                      {r.source === "fulfilment"
                        ? ` · ${r.return_days} return days`
                        : " · local shop"}
                    </small>
                    {r.description_en ? (
                      <small style={{ display: "block" }}>{r.description_en}</small>
                    ) : null}
                  </td>
                  <td data-label="Seller">
                    {r.source === "shop"
                      ? `${r.shop_name ?? "Shop"}${r.shop_city ? ` (${r.shop_city})` : ""}`
                      : r.seller_name}
                  </td>
                  <td data-label="Stock" className="rx-ltr">
                    {r.source === "shop" ? "Local shop" : `${r.sku_code} · ${r.hub_code}`}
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

        <h2 className="rx-h3" style={{ marginTop: 32 }}>
          Local shops to check
        </h2>
        <p className="rx-muted">
          Check the shop photo and name are real and match the area. Phone and hours show on the
          public shop page (T-568).
        </p>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Shop</th>
                <th>Where</th>
                <th>Sent</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {shops.length === 0 ? <EmptyRow cols={4} text="No shops waiting." /> : null}
              {shops.map((x) => (
                <tr key={x.shop_id}>
                  <td data-label="Shop">
                    {x.photo_path && urls.get(x.photo_path) ? (
                      <a href={urls.get(x.photo_path)} target="_blank" rel="noreferrer">
                        <img
                          src={urls.get(x.photo_path)}
                          alt=""
                          width={96}
                          height={72}
                          style={{ objectFit: "cover", borderRadius: 8, display: "block" }}
                        />
                      </a>
                    ) : null}
                    <strong dir="auto">{x.name}</strong>
                    {x.about ? (
                      <small style={{ display: "block" }} dir="auto">
                        {x.about}
                      </small>
                    ) : null}
                  </td>
                  <td data-label="Where">
                    <span dir="auto">{[x.area, x.city].filter(Boolean).join(", ") || "—"}</span>
                    {x.hours ? (
                      <small style={{ display: "block" }} dir="auto">
                        {x.hours}
                      </small>
                    ) : null}
                    {x.phone ? (
                      <small style={{ display: "block" }} className="rx-ltr">
                        {x.phone}
                      </small>
                    ) : null}
                  </td>
                  <td data-label="Sent">{x.submitted_at ? pkTime(x.submitted_at) : "—"}</td>
                  <td data-label="Decision">
                    <form action={moderateShop} style={{ display: "grid", gap: 8 }}>
                      <input type="hidden" name="shop" value={x.shop_id} />
                      <label className="rx-field__label" htmlFor={`sreason-${x.shop_id}`}>
                        Reason (to reject)
                      </label>
                      <input
                        id={`sreason-${x.shop_id}`}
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
