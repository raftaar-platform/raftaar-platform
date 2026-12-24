"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { bookingErrorFrom } from "../../../lib/booking/booking";
import {
  bookingKey,
  openOrders,
  sendTracking,
  type ShopifyOrder,
} from "../../../lib/shopify/orders";
import { isUuid } from "../../../lib/shared/format";
import { shopifyConfig } from "../../../lib/shopify/config";
import { freshShopifyToken } from "../../../lib/shopify/session";
import { supabaseServer } from "../../../lib/supabase/server";

export async function disconnectShopify(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  if (!isUuid(seller)) return;
  const supabase = await supabaseServer();
  await supabase.rpc("disconnect_shopify", { p_seller: seller });
  revalidatePath("/seller/shopify");
}

/** Book one Shopify order with Raftaar, then send the tracking back to Shopify (T-303 slice 2). */
export async function bookShopifyOrder(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  const order = String(fd.get("order") ?? "");
  const back = (r: string): never => redirect(`/seller/shopify?${new URLSearchParams({ r })}`);
  if (!isUuid(seller) || !/^gid:\/\/shopify\/Order\/\d+$/.test(order)) return back("book_failed");
  const supabase = await supabaseServer();
  const t = await freshShopifyToken(supabase, seller, shopifyConfig());
  const shop = t?.shop;
  const token = t?.token;
  if (!shop || !token) return back("not_connected");
  let o: ShopifyOrder | undefined;
  try {
    o = (await openOrders(shop, token)).find((x) => x.id === order);
  } catch {
    return back("shopify_down");
  }
  if (!o) return back("order_gone");
  const { data: cities } = await supabase
    .from("cities")
    .select("id, name")
    .eq("country_code", "PK")
    .ilike("name", o.receiver.city || "-");
  const city = (cities ?? [])[0]?.id as string | undefined;
  if (!city) return back("city");
  const { data, error } = await supabase.rpc("book_parcel", {
    p_receiver_name: o.receiver.name,
    p_receiver_phone: o.receiver.phone,
    p_receiver_address: o.receiver.address,
    p_receiver_city: city,
    p_weight_g: o.grams,
    p_cod_minor: o.codMinor,
    p_declared_minor: 0,
    p_booking_key: bookingKey(o.id),
    p_receiver_email: o.email,
    p_seller: seller,
  });
  if (error) return back(`book:${bookingErrorFrom(error.message)}`);
  const awb = String((data as { awb: string }).awb);
  let sent = false;
  try {
    sent = await sendTracking(shop, token, o.fulfillmentOrderIds, awb);
  } catch {
    sent = false;
  }
  revalidatePath("/seller/shopify");
  return back(sent ? `booked:${awb}` : `booked_no_tracking:${awb}`);
}
