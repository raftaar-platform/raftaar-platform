"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UUID } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

const MSG: Record<string, string> = {
  ok: "Saved.",
  reason: "Write a reason of 5 to 500 letters; the seller sees it.",
  not_in_review: "This listing is no longer waiting for a check.",
  category: "This category is closed or banned; reject the listing instead.",
  not_found: "Not found.",
};

/** Admin: approve a listing (goes live) or reject it with a reason (T-560). */
export async function moderate(fd: FormData): Promise<void> {
  const id = String(fd.get("listing") ?? "");
  const decision = fd.get("decision") === "approve" ? "approve" : "reject";
  if (!UUID.test(id)) redirect("/admin/listings");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("moderate_market_listing", {
    p_listing: id,
    p_decision: decision,
    p_reason: String(fd.get("reason") ?? ""),
  });
  revalidatePath("/admin/listings");
  const code = error ? "error" : String(data);
  redirect(
    `/admin/listings?${new URLSearchParams({ msg: MSG[code] ?? "Only admins can check listings." })}`,
  );
}

/** Admin: approve a local shop profile (goes public) or reject it with a reason (T-568). */
export async function moderateShop(fd: FormData): Promise<void> {
  const id = String(fd.get("shop") ?? "");
  const decision = fd.get("decision") === "approve" ? "approve" : "reject";
  if (!UUID.test(id)) redirect("/admin/listings");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("moderate_shop_profile", {
    p_shop: id,
    p_decision: decision,
    p_reason: String(fd.get("reason") ?? ""),
  });
  revalidatePath("/admin/listings");
  const code = error ? "error" : String(data);
  redirect(
    `/admin/listings?${new URLSearchParams({ msg: MSG[code] ?? "Only admins can check shops." })}`,
  );
}
