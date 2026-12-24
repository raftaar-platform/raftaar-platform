"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseLocation } from "../../../lib/public/local-jobs";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const CODES = ["TOO_FAR", "TOO_CLOSE", "ACTIVE_SELLER_ONLY", "CITY_NOT_SERVED"];

const back = (lang: string, q: Record<string, string>): never =>
  redirect(`/seller/local?${new URLSearchParams({ lang, ...q }).toString()}`);

/** Shop asks for a rider now (T-148). */
export async function requestRider(form: FormData): Promise<void> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const seller = String(form.get("seller") ?? "");
  const city = String(form.get("city") ?? "");
  const shop = parseLocation(String(form.get("shop_location") ?? ""));
  const buyer = parseLocation(String(form.get("buyer_location") ?? ""));
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const weight = Number(form.get("weight"));
  if (!shop || !buyer) back(lang, { e: "location" });
  if (
    !UUID.test(seller) ||
    !UUID.test(city) ||
    text("shop_address").length < 5 ||
    text("buyer_address").length < 5
  )
    back(lang, { e: "fields" });
  if (
    text("receiver").length < 2 ||
    !/^\+[1-9][0-9]{7,14}$/.test(text("phone")) ||
    !(weight >= 1 && weight <= 10000)
  )
    back(lang, { e: "fields" });
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("request_local_delivery", {
    p_seller: seller,
    p_city: city,
    p_pickup_address: text("shop_address"),
    p_pickup_lat: shop?.lat,
    p_pickup_lng: shop?.lng,
    p_drop_address: text("buyer_address"),
    p_drop_lat: buyer?.lat,
    p_drop_lng: buyer?.lng,
    p_receiver_name: text("receiver"),
    p_receiver_phone: text("phone"),
    p_weight_grams: Math.round(weight),
    p_cod_minor: 0,
  });
  if (error) back(lang, { e: CODES.find((c) => error.message.includes(c)) ?? "failed" });
  revalidatePath("/seller/local");
  const r = data as { ref?: string; handover_code?: string } | null;
  back(lang, { ok: r?.ref ?? "", code: r?.handover_code ?? "" });
}

export async function cancelRider(form: FormData): Promise<void> {
  const lang = form.get("lang") === "en" ? "en" : "ur";
  const id = String(form.get("job") ?? "");
  if (!UUID.test(id)) back(lang, { e: "failed" });
  const supabase = await supabaseServer();
  await supabase.rpc("cancel_local_job", { p_job: id, p_reason: "Cancelled by shop" });
  revalidatePath("/seller/local");
  back(lang, {});
}
