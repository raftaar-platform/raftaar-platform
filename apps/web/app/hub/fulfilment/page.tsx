import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { PACKAGING_LABEL } from "../../../lib/seller/fulfilment";
import { requireStaffDevice } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import {
  addBin,
  adjustStock,
  assignBin,
  cancelOrder,
  packOrder,
  pickOrder,
  receiveStock,
} from "./actions";

export const metadata: Metadata = { title: "Seller stock", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

interface Bin {
  id: string;
  code: string;
  kind: string;
  seller_id: string | null;
  fulfilment_stock:
    | { sku_id: string; qty: number; fulfilment_skus: { code: string; name: string } | null }[]
    | null;
}

/** Hub desk for seller stock (T-308): bins, receiving, counts, pick and pack. */
export default async function HubFulfilment({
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
  await requireStaffDevice(supabase, "/hub/fulfilment");
  const { data: nodes } = await supabase.rpc("my_hub_nodes");
  const mine = (nodes ?? []) as { id: string; code: string; city: string }[];
  const chosen = mine.find((n) => n.id === one(sp.node)) ?? mine[0];
  if (!chosen) notFound();

  const [{ data: bins }, { data: orders }, { data: sellers }] = await Promise.all([
    supabase
      .from("fulfilment_bins")
      .select(
        "id, code, kind, seller_id, fulfilment_stock(sku_id, qty, fulfilment_skus(code, name))",
      )
      .eq("node_id", chosen.id)
      .eq("active", true)
      .order("code"),
    supabase
      .from("fulfilment_orders")
      .select(
        "id, seller_id, reference, status, packaging, created_at, fulfilment_order_lines(qty, fulfilment_skus(code, name))",
      )
      .eq("node_id", chosen.id)
      .in("status", ["NEW", "PICKED"])
      .order("created_at"),
    supabase.rpc("fulfilment_sellers"),
  ]);
  const binRows = (bins ?? []) as unknown as Bin[];
  const sellerRows = (sellers ?? []) as { id: string; business_name: string }[];
  const sellerName = new Map(sellerRows.map((x) => [x.id, x.business_name]));
  const skusBySeller = new Map<string, { id: string; code: string; name: string }[]>();
  const { data: skus } = await supabase
    .from("fulfilment_skus")
    .select("id, code, name, seller_id")
    .eq("active", true)
    .in(
      "seller_id",
      [...new Set(binRows.map((b) => b.seller_id).filter((x): x is string => Boolean(x)))].concat([
        "00000000-0000-0000-0000-000000000000",
      ]),
    );
  for (const k of (skus ?? []) as { id: string; code: string; name: string; seller_id: string }[]) {
    skusBySeller.set(k.seller_id, [...(skusBySeller.get(k.seller_id) ?? []), k]);
  }
  const orderRows = (orders ?? []) as unknown as {
    id: string;
    reference: string;
    status: string;
    packaging: keyof typeof PACKAGING_LABEL;
    seller_id: string;
    fulfilment_order_lines:
      { qty: number; fulfilment_skus: { code: string; name: string } | null }[] | null;
  }[];
  const msg = one(sp.msg);
  const hidden = <input type="hidden" name="node" value={chosen.id} />;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <h1 className="rx-h2">Seller stock · {chosen.code}</h1>
        <p>
          <Link href={`/hub?node=${chosen.id}`}>Back to hub</Link>
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}

        <h2 className="rx-h3">Orders to pick and pack ({orderRows.length})</h2>
        {orderRows.map((o) => (
          <section key={o.id} className="rx-card rx-crates__box" style={{ marginBottom: 12 }}>
            <p>
              <strong>{sellerName.get(o.seller_id) ?? "Seller"}</strong> ·{" "}
              <span className="rx-ltr">{o.reference}</span> · {o.status} ·{" "}
              {PACKAGING_LABEL[o.packaging] ?? o.packaging}
            </p>
            <ul>
              {(o.fulfilment_order_lines ?? []).map((l, i) => (
                <li key={i}>
                  <span className="rx-ltr">{l.fulfilment_skus?.code}</span>{" "}
                  {l.fulfilment_skus?.name} × {l.qty}
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
              {o.status === "NEW" ? (
                <>
                  <form action={pickOrder}>
                    {hidden}
                    <input type="hidden" name="order" value={o.id} />
                    <button className="rx-btn rx-btn--primary" type="submit">
                      Picked from shelf
                    </button>
                  </form>
                  <form action={cancelOrder}>
                    {hidden}
                    <input type="hidden" name="order" value={o.id} />
                    <button className="rx-btn" type="submit">
                      Cancel
                    </button>
                  </form>
                </>
              ) : (
                <form action={packOrder} style={{ display: "flex", gap: 8, alignItems: "end" }}>
                  {hidden}
                  <input type="hidden" name="order" value={o.id} />
                  <label className="rx-field">
                    <span className="rx-field__label">Seller&apos;s parcel tracking number</span>
                    <input className="rx-input rx-ltr" name="awb" required placeholder="REPK…" />
                  </label>
                  <button className="rx-btn rx-btn--primary" type="submit">
                    Packed
                  </button>
                </form>
              )}
            </div>
          </section>
        ))}

        <h2 className="rx-h3">Bins</h2>
        {binRows.map((b) => {
          const skuList = b.seller_id ? (skusBySeller.get(b.seller_id) ?? []) : [];
          const empty = !(b.fulfilment_stock ?? []).some((x) => x.qty > 0);
          return (
            <section key={b.id} className="rx-card rx-crates__box" style={{ marginBottom: 12 }}>
              <p>
                <strong className="rx-ltr">{b.code}</strong> · {b.kind} ·{" "}
                {b.seller_id ? (sellerName.get(b.seller_id) ?? "seller") : "free"}
              </p>
              <ul>
                {(b.fulfilment_stock ?? [])
                  .filter((x) => x.qty > 0)
                  .map((x) => (
                    <li key={x.sku_id}>
                      <span className="rx-ltr">{x.fulfilment_skus?.code}</span>{" "}
                      {x.fulfilment_skus?.name}: {x.qty}
                    </li>
                  ))}
              </ul>
              {empty ? (
                <form action={assignBin} style={{ display: "flex", gap: 8, alignItems: "end" }}>
                  {hidden}
                  <input type="hidden" name="bin" value={b.id} />
                  <select className="rx-input" name="seller" defaultValue={b.seller_id ?? ""}>
                    <option value="">Free (no seller)</option>
                    {sellerRows.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.business_name}
                      </option>
                    ))}
                  </select>
                  <button className="rx-btn" type="submit">
                    Set seller
                  </button>
                </form>
              ) : null}
              {skuList.length ? (
                <>
                  <form
                    action={receiveStock}
                    style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}
                  >
                    {hidden}
                    <input type="hidden" name="bin" value={b.id} />
                    <select className="rx-input" name="sku">
                      {skuList.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.code} {k.name}
                        </option>
                      ))}
                    </select>
                    <input
                      className="rx-input rx-ltr"
                      name="qty"
                      inputMode="numeric"
                      placeholder="Counted units"
                      required
                    />
                    <input
                      className="rx-input rx-ltr"
                      name="ref"
                      placeholder="Delivery note / return ref"
                      required
                    />
                    <select className="rx-input" name="kind">
                      <option value="receive">New stock</option>
                      <option value="return">Returned item</option>
                    </select>
                    <button className="rx-btn rx-btn--secondary" type="submit">
                      Receive
                    </button>
                  </form>
                  {!empty ? (
                    <details>
                      <summary>Correct a count (hub manager)</summary>
                      <form
                        action={adjustStock}
                        style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}
                      >
                        {hidden}
                        <input type="hidden" name="bin" value={b.id} />
                        <select className="rx-input" name="sku">
                          {(b.fulfilment_stock ?? []).map((x) => (
                            <option key={x.sku_id} value={x.sku_id}>
                              {x.fulfilment_skus?.code}
                            </option>
                          ))}
                        </select>
                        <input
                          className="rx-input rx-ltr"
                          name="counted"
                          inputMode="numeric"
                          placeholder="Counted now"
                          required
                        />
                        <input
                          className="rx-input"
                          name="reason"
                          placeholder="Reason"
                          required
                          minLength={5}
                        />
                        <button className="rx-btn" type="submit">
                          Save count
                        </button>
                      </form>
                    </details>
                  ) : null}
                </>
              ) : null}
            </section>
          );
        })}
        <form
          action={addBin}
          className="rx-card rx-crates__box"
          style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}
        >
          {hidden}
          <label className="rx-field">
            <span className="rx-field__label">New bin code</span>
            <input className="rx-input rx-ltr" name="code" required placeholder="A-01" />
          </label>
          <select className="rx-input" name="kind">
            <option value="BIN">Shelf bin</option>
            <option value="PALLET">Pallet</option>
          </select>
          <button className="rx-btn rx-btn--secondary" type="submit">
            Add
          </button>
        </form>
      </main>
      <SiteFooter />
    </>
  );
}
