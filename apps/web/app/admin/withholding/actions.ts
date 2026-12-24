"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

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

const KINDS = ["income_tax", "sales_tax"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Record a deposit of withheld tax with FBR (CPR); a second person approves (T-176). */
export async function recordDeposit(form: FormData): Promise<void> {
  const kind = String(form.get("kind") ?? "");
  const from = String(form.get("pfrom") ?? "");
  const to = String(form.get("pto") ?? "");
  const on = String(form.get("on") ?? "");
  const rupees = String(form.get("amount") ?? "").replace(/[,\s]/g, "");
  const q = String(form.get("q") ?? "");
  let r = "failed";
  if (
    KINDS.includes(kind) &&
    DATE.test(from) &&
    DATE.test(to) &&
    DATE.test(on) &&
    /^\d{1,9}$/.test(rupees)
  ) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("record_wht_deposit", {
      p_kind: kind,
      p_from: from,
      p_to: to,
      p_cpr: String(form.get("cpr") ?? "").trim(),
      p_amount_minor: Number(rupees) * 100,
      p_deposited_on: on,
    });
    r = error ? "failed" : String(data);
  } else {
    r = "dates";
  }
  revalidatePath("/admin/withholding");
  redirect(`/admin/withholding?r=${encodeURIComponent(r)}${q}`);
}

export async function approveDeposit(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const q = String(form.get("q") ?? "");
  let r = "failed";
  if (UUID.test(id)) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("approve_wht_deposit", { p_deposit: id });
    r = error ? "failed" : String(data);
  }
  revalidatePath("/admin/withholding");
  redirect(`/admin/withholding?r=${encodeURIComponent(r)}${q}`);
}
