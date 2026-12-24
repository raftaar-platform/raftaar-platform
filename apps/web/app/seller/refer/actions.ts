"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

const MSG: Record<string, string> = {
  ok: "Code applied. You get Rs 20 back on each of your first 10 delivered parcels.",
  code: "That code was not found. Check the letters and try again.",
  already: "You have already used a referral code.",
  too_late: "Codes can be used only in your first 30 days and before your first delivered parcel.",
  self: "You cannot use your own code or the code of a shop with the same owner, phone or address.",
  ring: "Two shops cannot refer each other.",
  cap: "This code has reached its yearly limit.",
};

export async function applyCode(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  if (!isUuid(seller)) redirect("/seller/refer");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("apply_referral_code", {
    p_seller: seller,
    p_code: String(fd.get("code") ?? ""),
  });
  revalidatePath("/seller/refer");
  const code = error ? "error" : String(data);
  redirect(
    `/seller/refer?${new URLSearchParams({ msg: MSG[code] ?? "Could not save. Try again." })}`,
  );
}
