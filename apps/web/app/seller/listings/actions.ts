"use server";

import { listingProblem, rupeesToMinor } from "@raftaar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UUID } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

const back = (lang: string, msg: string, edit?: string): never => {
  const p = new URLSearchParams({ lang: lang === "en" ? "en" : "ur", msg });
  if (edit) p.set("edit", edit);
  redirect(`/seller/listings?${p}`);
};

const num = (v: FormDataEntryValue | null): number | null => {
  const s = String(v ?? "")
    .replace(/,/g, "")
    .trim();
  return s === "" ? null : Number(s);
};

/** Save a listing as a draft or send it for review (T-560). */
export async function saveListing(fd: FormData): Promise<void> {
  const lang = String(fd.get("lang") ?? "ur");
  const seller = String(fd.get("seller") ?? "");
  const sku = String(fd.get("sku") ?? "");
  const node = String(fd.get("node") ?? "");
  const category = String(fd.get("category") ?? "");
  const edit = String(fd.get("edit") ?? "") || undefined;
  if (!UUID.test(seller)) back(lang, "not_found");
  if (!UUID.test(sku)) back(lang, "sku", edit);
  if (!UUID.test(node)) back(lang, "node", edit);
  if (!UUID.test(category)) back(lang, "category", edit);
  const input = {
    titleEn: String(fd.get("title_en") ?? ""),
    titleUr: String(fd.get("title_ur") ?? ""),
    descriptionEn: String(fd.get("description_en") ?? ""),
    descriptionUr: String(fd.get("description_ur") ?? ""),
    priceRupees: num(fd.get("price")) ?? Number.NaN,
    compareAtRupees: num(fd.get("compare_at")),
    returnDays: num(fd.get("return_days")) ?? 7,
  };
  const problem = listingProblem(input);
  if (problem) back(lang, problem, edit);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("save_market_listing", {
    p_seller: seller,
    p_sku: sku,
    p_node: node,
    p_category: category,
    p_title_en: input.titleEn,
    p_title_ur: input.titleUr,
    p_description_en: input.descriptionEn,
    p_description_ur: input.descriptionUr,
    p_price_minor: rupeesToMinor(input.priceRupees),
    p_compare_at_minor:
      input.compareAtRupees === null ? null : rupeesToMinor(input.compareAtRupees),
    p_return_days: input.returnDays,
    p_submit: fd.get("submit") === "1",
  });
  revalidatePath("/seller/listings");
  const code = error ? "error" : String(data);
  back(lang, code, code === "draft" || code === "review" ? undefined : edit);
}

/** Submit, pause, resume or remove a listing. */
export async function listingAction(fd: FormData): Promise<void> {
  const lang = String(fd.get("lang") ?? "ur");
  const id = String(fd.get("listing") ?? "");
  const action = String(fd.get("action") ?? "");
  if (!UUID.test(id) || !["submit", "pause", "resume", "remove"].includes(action))
    back(lang, "not_found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("set_market_listing_state", {
    p_listing: id,
    p_action: action,
  });
  revalidatePath("/seller/listings");
  back(lang, error ? "error" : String(data));
}
