"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rupeesToMinor } from "../../../lib/hub/load-board";
import { isUuid } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

const MSG: Record<string, string> = {
  ok: "Saved.",
  reference: "Enter the bank or wallet transfer reference (4 to 60 letters, digits or dashes).",
  reference_used: "That transfer reference was already used for a different seller or amount.",
  amount: "Enter the amount received in rupees.",
  not_found: "Seller not found.",
  month_not_finished: "Fees can be posted only after the month ends.",
  already_posted: "This month is already posted.",
};
const back = (code: string): never =>
  redirect(
    `/admin/fulfilment?${new URLSearchParams({ msg: MSG[code] ?? "Only finance can do this." })}`,
  );

export async function recordAdvance(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  const amount = rupeesToMinor(String(fd.get("amount") ?? ""));
  if (!isUuid(seller)) back("not_found");
  if (amount === null) back("amount");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("record_fulfilment_advance", {
    p_seller: seller,
    p_amount_minor: amount,
    p_bank_reference: String(fd.get("ref") ?? ""),
  });
  revalidatePath("/admin/fulfilment");
  back(error ? "error" : String(data));
}

export async function postFees(fd: FormData): Promise<void> {
  const seller = String(fd.get("seller") ?? "");
  const month = String(fd.get("month") ?? "");
  if (!isUuid(seller) || !/^\d{4}-\d{2}-01$/.test(month)) back("not_found");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("post_fulfilment_fees", {
    p_seller: seller,
    p_month: month,
  });
  revalidatePath("/admin/fulfilment");
  back(error ? "error" : String((data as { result?: string } | null)?.result ?? "error"));
}
