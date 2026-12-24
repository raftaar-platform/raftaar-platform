import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { PACKAGING_LABEL, PACKAGINGS, priceMonth } from "../../../lib/seller/fulfilment";

import { supabaseServer } from "../../../lib/supabase/server";
import { cancelOrder, createOrder, saveSku } from "./actions";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Stock at Raftaar hubs", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

/** Seller: products kept at our hubs, stock, orders to pack, and this month's fulfilment charges (T-308). */
export default async function SellerFulfilment({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const seller = (roles ?? []).find((r) => r.role === "seller_owner" || r.role === "seller_staff")
    ?.seller_id as string | undefined;
  if (!seller) redirect("/seller/onboarding");

  const pkNow = new Date(Date.now() + 5 * 3600_000);
  const month = `${pkNow.toISOString().slice(0, 7)}-01`;
  const [{ data: skus }, { data: stock }, { data: orders }, { data: raw }] = await Promise.all([
    supabase
      .from("fulfilment_skus")
      .select("id, code, name")
      .eq("seller_id", seller)
      .eq("active", true)
      .order("code"),
    supabase.from("fulfilment_stock").select("sku_id, qty, fulfilment_bins(node_id, nodes(code))"),
    supabase
      .from("fulfilment_orders")
      .select(
        "id, reference, status, packaging, created_at, parcels(awb), fulfilment_order_lines(qty, fulfilment_skus(code))",
      )
      .eq("seller_id", seller)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase.rpc("fulfilment_month", { p_seller: seller, p_month: month }),
  ]);
  const { data: adv } = await supabase.rpc("fulfilment_advance_status", { p_seller: seller });
  const advance = (adv ?? {}) as {
    paid_minor?: number;
    left_minor?: number;
    needed_for_next_bin_minor?: number;
  };
  const skuRows = (skus ?? []) as { id: string; code: string; name: string }[];
  const stockRows = (stock ?? []) as unknown as {
    sku_id: string;
    qty: number;
    fulfilment_bins: { node_id: string; nodes: { code: string } | null } | null;
  }[];
  const onHand = new Map<string, number>();
  const hubs = new Map<string, string>();
  for (const s of stockRows) {
    onHand.set(s.sku_id, (onHand.get(s.sku_id) ?? 0) + s.qty);
    if (s.fulfilment_bins)
      hubs.set(s.fulfilment_bins.node_id, s.fulfilment_bins.nodes?.code ?? "Hub");
  }
  const orderRows = (orders ?? []) as unknown as {
    id: string;
    reference: string;
    status: string;
    packaging: keyof typeof PACKAGING_LABEL;
    parcels: { awb: string } | null;
    fulfilment_order_lines: { qty: number; fulfilment_skus: { code: string } | null }[] | null;
  }[];
  const st = priceMonth(raw, month);
  const msg = typeof sp.msg === "string" ? sp.msg : null;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 820 }}>
        <h1 className="rx-h2">Stock at Raftaar hubs · ہب پر آپ کا اسٹاک</h1>
        <p className="rx-muted">
          Keep your products at our hub. You send an order here; we pick, pack and hand it to the
          rider. Book the parcel as usual and we attach it when packing.{" "}
          <Link href="/seller">Back to dashboard</Link>
        </p>
        <p>
          <Link href="/seller/listings" className="rx-btn rx-btn--secondary">
            Sell on the marketplace · مارکیٹ پلیس پر بیچیں
          </Link>
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}

        <h2 className="rx-h3">This month&apos;s fulfilment charges</h2>
        <table className="rx-table">
          <tbody>
            <tr>
              <td>Receiving</td>
              <td className="rx-ltr">{rs(st.receivingMinor)}</td>
            </tr>
            <tr>
              <td>Storage</td>
              <td className="rx-ltr">{rs(st.storageMinor)}</td>
            </tr>
            <tr>
              <td>Pick and pack</td>
              <td className="rx-ltr">{rs(st.pickPackMinor)}</td>
            </tr>
            <tr>
              <td>Packaging</td>
              <td className="rx-ltr">{rs(st.packagingMinor)}</td>
            </tr>
            <tr>
              <td>Returns handling</td>
              <td className="rx-ltr">{rs(st.returnsMinor)}</td>
            </tr>
            <tr>
              <th>Total so far</th>
              <th className="rx-ltr">{rs(st.totalMinor)}</th>
            </tr>
          </tbody>
        </table>
        <p className="rx-muted" style={{ fontSize: 14 }}>
          Rates: receiving Rs 5 a unit (min Rs 200 a delivery); storage Rs 200 a bin or Rs 3,000 a
          pallet a month (first 30 days free); pick and pack Rs 30 an order + Rs 5 each extra item;
          returns Rs 30. Estimate until the month closes. After the month ends the fees are taken
          from your advance first, then from your COD payout.
        </p>

        <h2 className="rx-h3">Advance</h2>
        <p>
          Paid <span className="rx-ltr">{rs(advance.paid_minor ?? 0)}</span> · left{" "}
          <span className="rx-ltr">{rs(advance.left_minor ?? 0)}</span>. To hold one more bin, total
          advance paid must reach{" "}
          <span className="rx-ltr">{rs(advance.needed_for_next_bin_minor ?? 120000)}</span> (a month
          of each bin plus Rs 1,000). Send it by bank or wallet and share the reference with us.
        </p>

        <h2 className="rx-h3">Products and stock</h2>
        <table className="rx-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Product</th>
              <th>At our hubs</th>
            </tr>
          </thead>
          <tbody>
            {skuRows.map((s) => (
              <tr key={s.id}>
                <td className="rx-ltr">{s.code}</td>
                <td>{s.name}</td>
                <td className="rx-ltr">{onHand.get(s.id) ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form action={saveSku} className="rx-card rx-crates__box" style={{ margin: "12px 0" }}>
          <input type="hidden" name="seller" value={seller} />
          <label className="rx-field">
            <span className="rx-field__label">SKU code</span>
            <input className="rx-input rx-ltr" name="code" required maxLength={40} />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Product name</span>
            <input className="rx-input" name="name" required maxLength={120} />
          </label>
          <button className="rx-btn rx-btn--secondary" type="submit">
            Add product
          </button>
        </form>

        <h2 className="rx-h3">New order to pack</h2>
        {hubs.size === 0 ? (
          <p>No stock at our hubs yet. Bring your stock to the hub; staff will count it in.</p>
        ) : (
          <form action={createOrder} className="rx-card rx-crates__box">
            <input type="hidden" name="seller" value={seller} />
            <label className="rx-field">
              <span className="rx-field__label">Hub</span>
              <select className="rx-input" name="node">
                {[...hubs].map(([id, code]) => (
                  <option key={id} value={id}>
                    {code}
                  </option>
                ))}
              </select>
            </label>
            <label className="rx-field">
              <span className="rx-field__label">Your order reference</span>
              <input className="rx-input rx-ltr" name="reference" required maxLength={40} />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">Packaging</span>
              <select className="rx-input" name="packaging">
                {PACKAGINGS.map((p) => (
                  <option key={p} value={p}>
                    {PACKAGING_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            {skuRows
              .filter((s) => (onHand.get(s.id) ?? 0) > 0)
              .map((s) => (
                <label key={s.id} className="rx-field">
                  <span className="rx-field__label">
                    {s.name} ({onHand.get(s.id)} at hub)
                  </span>
                  <input
                    className="rx-input rx-ltr"
                    name={`qty:${s.id}`}
                    inputMode="numeric"
                    placeholder="0"
                  />
                </label>
              ))}
            <button className="rx-btn rx-btn--primary" type="submit">
              Send order
            </button>
          </form>
        )}

        <h2 className="rx-h3">Recent orders</h2>
        {orderRows.length === 0 ? <p>No orders yet.</p> : null}
        <ul>
          {orderRows.map((o) => (
            <li key={o.id}>
              <strong className="rx-ltr">{o.reference}</strong> · {o.status} ·{" "}
              {(o.fulfilment_order_lines ?? [])
                .map((l) => `${l.fulfilment_skus?.code} × ${l.qty}`)
                .join(", ")}
              {o.parcels ? <span className="rx-ltr"> · {o.parcels.awb}</span> : null}
              {o.status === "NEW" ? (
                <form action={cancelOrder} style={{ display: "inline", marginInlineStart: 8 }}>
                  <input type="hidden" name="order" value={o.id} />
                  <button className="rx-btn" type="submit">
                    Cancel
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
