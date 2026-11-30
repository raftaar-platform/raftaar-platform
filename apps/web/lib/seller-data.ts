import { sellerNetMinor, type ParcelState } from "@raftaar/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EMPTY_DASHBOARD, IN_TRANSIT_STATES, type SellerDashboardData } from "./seller-dashboard";

interface ParcelRow {
  id: string;
  awb: string;
  receiver_name: string;
  receiver_city_id: string;
  state: ParcelState;
  cod_amount_minor: number;
  delivery_fee_minor: number;
  price_breakdown: { cod_fee_minor?: number; insurance_minor?: number; tax_minor?: number } | null;
  delivered_at: string | null;
  updated_at: string;
  created_at: string;
}

/**
 * Loads the seller home screen with the signed-in person's own session. Row-level security
 * decides what they may see; nothing here uses a service key.
 */
export async function loadSellerDashboard(
  supabase: SupabaseClient,
  sellerId: string,
): Promise<SellerDashboardData> {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();

  const [seller, parcels, payouts, items, disputes, accounts] = await Promise.all([
    supabase.from("sellers").select("business_name").eq("id", sellerId).maybeSingle(),
    supabase
      .from("parcels")
      .select(
        "id, awb, receiver_name, receiver_city_id, state, cod_amount_minor, delivery_fee_minor, price_breakdown, delivered_at, updated_at, created_at",
      )
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("payouts")
      .select("amount_minor, status, due_by, paid_at, payout_account_id")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("payout_items").select("parcel_id"),
    supabase.from("disputes").select("id", { count: "exact", head: true }).eq("status", "OPEN"),
    supabase.from("seller_payout_accounts").select("id, account_last4").eq("seller_id", sellerId),
  ]);

  const rows = (parcels.data ?? []) as ParcelRow[];
  const paidIds = new Set((items.data ?? []).map((i: { parcel_id: string }) => i.parcel_id));

  const cityIds = [...new Set(rows.slice(0, 8).map((r) => r.receiver_city_id))];
  const cities = cityIds.length
    ? await supabase.from("cities").select("id, name").in("id", cityIds)
    : { data: [] as { id: string; name: string }[] };
  const cityName = new Map(
    (cities.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]),
  );

  const toBePaid = rows
    .filter((r) => (r.state === "DELIVERED" || r.state === "RTO_DELIVERED") && !paidIds.has(r.id))
    .reduce(
      (sum, r) =>
        sum +
        sellerNetMinor({
          id: r.id,
          state: r.state as "DELIVERED" | "RTO_DELIVERED",
          codMinor: r.cod_amount_minor,
          deliveryFeeMinor: r.delivery_fee_minor,
          otherChargesMinor:
            (r.price_breakdown?.cod_fee_minor ?? 0) +
            (r.price_breakdown?.insurance_minor ?? 0) +
            (r.price_breakdown?.tax_minor ?? 0),
          riderId: null,
          deliveredAt: null,
          inPayout: false,
          openDispute: false,
        }),
      0,
    );

  type PayoutRow = {
    amount_minor: number;
    status: string;
    due_by: string;
    paid_at: string | null;
    payout_account_id: string | null;
  };
  const payoutRows = (payouts.data ?? []) as PayoutRow[];
  const upcoming = payoutRows
    .filter((p) => p.status === "DRAFT" || p.status === "APPROVED")
    .sort((a, b) => a.due_by.localeCompare(b.due_by))[0];
  const paid = payoutRows
    .filter((p) => p.status === "PAID" && p.paid_at)
    .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0];
  const last4 = new Map(
    (accounts.data ?? []).map((a: { id: string; account_last4: string }) => [
      a.id,
      a.account_last4,
    ]),
  );

  return {
    ...EMPTY_DASHBOARD,
    shopName: (seller.data as { business_name: string } | null)?.business_name ?? "",
    openComplaints: disputes.count ?? 0,
    inTransit: rows.filter((r) => IN_TRANSIT_STATES.includes(r.state)).length,
    outForDelivery: rows.filter((r) => r.state === "OUT_FOR_DELIVERY").length,
    deliveredThisWeek: rows.filter(
      (r) => r.state === "DELIVERED" && (r.delivered_at ?? "") >= weekAgo,
    ).length,
    returnedThisWeek: rows.filter((r) => r.state === "RTO_DELIVERED" && r.updated_at >= weekAgo)
      .length,
    toBePaidMinor: Math.max(0, toBePaid),
    nextPayout: upcoming
      ? {
          amountMinor: upcoming.amount_minor,
          dueBy: upcoming.due_by,
          accountLast4: upcoming.payout_account_id
            ? (last4.get(upcoming.payout_account_id) ?? null)
            : null,
        }
      : null,
    lastPaid: paid?.paid_at ? { amountMinor: paid.amount_minor, paidAt: paid.paid_at } : null,
    recent: rows.slice(0, 8).map((r) => ({
      awb: r.awb,
      buyer: r.receiver_name,
      city: cityName.get(r.receiver_city_id) ?? "",
      state: r.state,
      codMinor: r.cod_amount_minor,
    })),
  };
}
