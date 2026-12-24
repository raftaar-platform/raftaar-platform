"use server";

import { parsePriceMinor } from "@raftaar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { normalisePkPhone, SHOP_PHOTO_BUCKET } from "../../lib/market/local-shop";
import { imageType } from "../../lib/rider/rider";
import { UUID } from "../../lib/shared/format";
import { supabaseServer } from "../../lib/supabase/server";

type Lang = "ur" | "en";
const langOf = (fd: FormData): Lang => (fd.get("lang") === "en" ? "en" : "ur");

export type UploadResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: "upload" | "no_shop" };

/**
 * T-568: upload one shop or product photo (already shrunk on the phone) into the shop's own
 * folder of the private bucket. Opens the shop first if the shopkeeper has none yet.
 */
export async function uploadShopPhoto(fd: FormData): Promise<UploadResult> {
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0 || file.size > 5_000_000) {
    return { ok: false, error: "upload" };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { ok: false, error: "upload" };
  const supabase = await supabaseServer();
  const name = String(fd.get("shop_name") ?? "").trim();
  let shopId: string | null = null;
  const { data: mine } = await supabase.rpc("my_shop_market");
  shopId = (mine as { shop?: { id?: string } } | null)?.shop?.id ?? null;
  if (!shopId) {
    if (name.length < 2) return { ok: false, error: "no_shop" };
    const { data, error } = await supabase.rpc("ensure_my_shop", { p_name: name.slice(0, 80) });
    if (error || typeof data !== "string") return { ok: false, error: "no_shop" };
    shopId = data;
  }
  const path = `${shopId}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from(SHOP_PHOTO_BUCKET)
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return { ok: false, error: "upload" };
  return { ok: true, path };
}

/** Saves the public shop profile; a new name or photo goes to an admin first. */
export async function saveShopProfile(fd: FormData): Promise<void> {
  const lang = langOf(fd);
  const back = (q: string): never => redirect(`/dukaan/shop?lang=${lang}&${q}`);
  const name = String(fd.get("name") ?? "").trim();
  const phone = normalisePkPhone(String(fd.get("phone") ?? ""));
  if (phone === null) back("error=phone");
  const lat = Number(fd.get("lat"));
  const lng = Number(fd.get("lng"));
  const hasPin = String(fd.get("lat") ?? "") !== "" && Number.isFinite(lat) && Number.isFinite(lng);
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/dukaan/shop&lang=${lang}`);
  if (name.length >= 2) {
    await supabase.rpc("ensure_my_shop", {
      p_name: name.slice(0, 80),
      p_city: String(fd.get("city") ?? "") || null,
      p_phone: phone || null,
    });
  }
  const submit = fd.get("submit") !== "draft";
  const { data, error } = await supabase.rpc("save_shop_profile", {
    p_name: name,
    p_city: String(fd.get("city") ?? ""),
    p_phone: phone || null,
    p_area: String(fd.get("area") ?? ""),
    p_hours: String(fd.get("hours") ?? ""),
    p_about: String(fd.get("about") ?? ""),
    p_lat: hasPin ? Math.round(lat * 1e6) / 1e6 : null,
    p_lng: hasPin ? Math.round(lng * 1e6) / 1e6 : null,
    p_photo_path: String(fd.get("photo_path") ?? ""),
    p_show_phone: fd.get("show_phone") === "on",
    p_submit: submit,
  });
  if (error) back("error=failed");
  const code = String(data);
  revalidatePath("/dukaan/shop");
  if (code === "review" || code === "live" || code === "draft") {
    back(`msg=${code === "review" ? "sent" : "saved"}`);
  }
  back(`error=${encodeURIComponent(code)}`);
}

/** Creates or edits a product: photos, title and price required. */
export async function saveShopProduct(fd: FormData): Promise<void> {
  const lang = langOf(fd);
  const back = (q: string): never => redirect(`/dukaan/products?lang=${lang}&${q}`);
  const id = String(fd.get("listing") ?? "");
  const category = String(fd.get("category") ?? "");
  const item = String(fd.get("item") ?? "");
  const photos = fd
    .getAll("photo_path")
    .map(String)
    .filter((p) => /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png)$/.test(p))
    .slice(0, 3);
  const price = parsePriceMinor(String(fd.get("price") ?? ""));
  if (price === null) back(`error=price${id ? `&edit=${id}` : "&add=1"}`);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("save_shop_listing", {
    p_listing: UUID.test(id) ? id : null,
    p_category: UUID.test(category) ? category : null,
    p_title: String(fd.get("title") ?? ""),
    p_details: String(fd.get("details") ?? ""),
    p_price_minor: price,
    p_stock_available: fd.get("stock") !== "out",
    p_photos: photos,
    p_item: UUID.test(item) ? item : null,
    p_submit: fd.get("submit") !== "draft",
  });
  if (error) back("error=failed");
  const code = String((data as { code?: string } | null)?.code ?? "failed");
  revalidatePath("/dukaan/products");
  if (code === "review" || code === "draft") back(`msg=${code === "review" ? "sent" : "saved"}`);
  back(`error=${encodeURIComponent(code)}${id ? `&edit=${id}` : "&add=1"}`);
}

/** In/out of stock (stays live), submit, or remove. */
export async function shopProductAction(fd: FormData): Promise<void> {
  const lang = langOf(fd);
  const id = String(fd.get("listing") ?? "");
  const act = String(fd.get("act") ?? "");
  if (!UUID.test(id)) redirect(`/dukaan/products?lang=${lang}`);
  const supabase = await supabaseServer();
  if (act === "in" || act === "out") {
    await supabase.rpc("set_shop_listing_stock", { p_listing: id, p_available: act === "in" });
  } else if (act === "submit" || act === "remove") {
    await supabase.rpc("set_market_listing_state", { p_listing: id, p_action: act });
  }
  revalidatePath("/dukaan/products");
  redirect(`/dukaan/products?lang=${lang}${act === "submit" ? "&msg=sent" : ""}`);
}
