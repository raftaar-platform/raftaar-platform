"use server";

import { revalidatePath } from "next/cache";
import { pickedFile } from "../../../components/ui/PhotoPick";
import { cleanLast4, cleanTxn, type PayError, payErrorFrom } from "../../../lib/seller/payouts";
import { imageType } from "../../../lib/rider/rider";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

export async function approvePayout(id: string): Promise<PayError | "ok"> {
  if (!UUID.test(id)) return "failed";
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("approve_payout", { p_payout_id: id });
  if (error) return "failed";
  revalidatePath("/admin/payouts");
  return "ok";
}

/** Second finance person pays: slip photo, bank transaction ID and Raftaar source account. */
export async function payPayout(form: FormData): Promise<PayError | "ok"> {
  const id = String(form.get("payout") ?? "");
  if (!UUID.test(id)) return "failed";
  const txn = cleanTxn(form.get("txn"));
  if (!txn) return "txn";
  const last4 = cleanLast4(form.get("last4"));
  if (!last4) return "last4";
  const photo = pickedFile(form, "slip");
  if (!photo || photo.size === 0 || photo.size > 5_000_000) return "photo";
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return "photo";
  const supabase = await supabaseServer();
  const path = `${id}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from("payout-slips")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return "photo";
  const { error } = await supabase.rpc("mark_payout_paid", {
    p_payout_id: id,
    p_bank_transaction_id: txn,
    p_slip_path: path,
    p_source_account_last4: last4,
  });
  if (error) return payErrorFrom(error.message);
  revalidatePath("/admin/payouts");
  return "ok";
}
