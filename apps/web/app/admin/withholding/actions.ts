"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;

/** Finance records a seller's NTN and FBR Active Taxpayers List status (T-175). */
export async function saveTaxStatus(form: FormData): Promise<void> {
  const seller = String(form.get("seller") ?? "");
  const atl = String(form.get("atl") ?? "");
  const q = String(form.get("q") ?? "");
  let r = "failed";
  if (UUID.test(seller)) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("set_seller_tax_status", {
      p_seller: seller,
      p_ntn: String(form.get("ntn") ?? "").trim() || null,
      p_atl_status: atl,
    });
    r = error ? "failed" : String(data);
  }
  revalidatePath("/admin/withholding");
  redirect(`/admin/withholding?r=${encodeURIComponent(r)}${q}`);
}
