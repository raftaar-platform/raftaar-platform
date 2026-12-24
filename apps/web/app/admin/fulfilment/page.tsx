import { EmptyRow } from "../../../components/ui/EmptyRow";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { rs } from "../../../lib/shared/format";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { postFees, recordAdvance } from "./actions";

export const metadata: Metadata = { title: "Fulfilment money", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Finance: sellers' fulfilment advances and monthly fees taken from COD (T-309, ADR 0036). */
export default async function FulfilmentMoney({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/fulfilment");
  const [{ data: holds }, { data: advances }, { data: postings }, { data: sellers }] =
    await Promise.all([
      supabase.from("fulfilment_bin_holds").select("seller_id, ended_on"),
      supabase.from("fulfilment_advances").select("seller_id, amount_minor"),
      supabase
        .from("fulfilment_fee_postings")
        .select("seller_id, month, fee_minor, from_prepaid, from_cod"),
      supabase
        .from("sellers")
        .select("id, business_name")
        .eq("status", "active")
        .order("business_name")
        .limit(500),
    ]);
  const holdSellers = new Set(((holds ?? []) as { seller_id: string }[]).map((h) => h.seller_id));
  const paid = new Map<string, number>();
  for (const a of (advances ?? []) as { seller_id: string; amount_minor: number }[]) {
    paid.set(a.seller_id, (paid.get(a.seller_id) ?? 0) + a.amount_minor);
  }
  const posted = (postings ?? []) as {
    seller_id: string;
    month: string;
    fee_minor: number;
    from_prepaid: number;
    from_cod: number;
  }[];
  const allSellers = (sellers ?? []) as { id: string; business_name: string }[];
  const name = new Map(allSellers.map((s) => [s.id, s.business_name]));
  const pk = new Date(Date.now() + 5 * 3600_000);
  const lastMonth = new Date(Date.UTC(pk.getUTCFullYear(), pk.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 10);
  const msg = typeof sp.msg === "string" ? sp.msg : null;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 860 }}>
        <h1 className="rx-h2">Fulfilment money</h1>
        <p className="rx-muted">
          Advance before bins: a month of each bin (Rs 200; pallet Rs 3,000) plus Rs 1,000. Monthly
          fees come from the advance first, then from the seller&apos;s COD payout.
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}

        <h2 className="rx-h3">Record an advance received</h2>
        <form action={recordAdvance} className="rx-card rx-crates__box">
          <label className="rx-field">
            <span className="rx-field__label">Seller</span>
            <select className="rx-input" name="seller" required>
              {allSellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.business_name}
                </option>
              ))}
            </select>
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Amount received (Rs)</span>
            <input className="rx-input rx-ltr" name="amount" inputMode="numeric" required />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Bank or wallet transfer reference</span>
            <input className="rx-input rx-ltr" name="ref" required maxLength={60} />
          </label>
          <button className="rx-btn rx-btn--primary" type="submit">
            Record advance
          </button>
        </form>

        <h2 className="rx-h3">Sellers with stock at our hubs</h2>
        <table className="rx-table">
          <thead>
            <tr>
              <th>Seller</th>
              <th>Advance paid</th>
              <th>Fees for {lastMonth.slice(0, 7)}</th>
            </tr>
          </thead>
          <tbody>
            {holdSellers.size === 0 ? (
              <EmptyRow cols={3} text="No seller has fulfilment bins yet." />
            ) : null}
            {[...holdSellers].map((id) => {
              const p = posted.find((x) => x.seller_id === id && x.month === lastMonth);
              return (
                <tr key={id}>
                  <td>{name.get(id) ?? "Seller"}</td>
                  <td className="rx-ltr">{rs(paid.get(id) ?? 0)}</td>
                  <td>
                    {p ? (
                      <span className="rx-ltr">
                        {rs(p.fee_minor)} ({rs(p.from_prepaid)} advance, {rs(p.from_cod)} COD)
                      </span>
                    ) : (
                      <form action={postFees}>
                        <input type="hidden" name="seller" value={id} />
                        <input type="hidden" name="month" value={lastMonth} />
                        <button className="rx-btn" type="submit">
                          Post fees
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </main>
      <SiteFooter />
    </>
  );
}
