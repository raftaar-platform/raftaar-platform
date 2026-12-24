"use server";

import { revalidatePath } from "next/cache";
import { pickedFile } from "../../components/ui/PhotoPick";
import { imageType } from "../../lib/rider/rider";
import {
  type CashFailure,
  cashErrorFrom,
  cleanSlip,
  countedToMinor,
} from "../../lib/hub/cash-desk";
import { supabaseServer } from "../../lib/supabase/server";
import { UUID } from "../../lib/shared/format";

export interface CashState {
  readonly failure: CashFailure | null;
  readonly saved: boolean;
}

/** Close the day (ADR 0017/0018): refused while the count is short; a second press is safe. */
export async function closeDay(_prev: CashState, form: FormData): Promise<CashState> {
  const node = String(form.get("node") ?? "");
  const counted = countedToMinor(form.get("counted"));
  const note = String(form.get("note") ?? "").trim();
  if (!UUID.test(node)) return { failure: { error: "not_staff" }, saved: false };
  if (counted === null) return { failure: { error: "count" }, saved: false };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("close_cash_day", {
    p_node: node,
    p_counted_minor: counted,
    p_reason: note === "" ? null : note.slice(0, 300),
  });
  if (error) return { failure: cashErrorFrom(error.message, error.hint), saved: false };
  revalidatePath("/cash");
  return { failure: null, saved: true };
}

/** Bank deposit with its slip number (ADR 0016): never more than the cash held; slip used once. */
export async function bankDeposit(_prev: CashState, form: FormData): Promise<CashState> {
  const node = String(form.get("node") ?? "");
  const amount = countedToMinor(form.get("amount"));
  const slip = cleanSlip(form.get("slip"));
  if (!UUID.test(node)) return { failure: { error: "not_staff" }, saved: false };
  if (amount === null || amount <= 0) return { failure: { error: "amount" }, saved: false };
  if (!slip) return { failure: { error: "slip" }, saved: false };
  const photo = pickedFile(form, "slip_photo");
  if (!photo || photo.size === 0 || photo.size > 5_000_000)
    return { failure: { error: "photo" }, saved: false };
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { failure: { error: "photo" }, saved: false };
  const supabase = await supabaseServer();
  const path = `${node}/${crypto.randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
  const up = await supabase.storage
    .from("deposit-slips")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return { failure: { error: "photo" }, saved: false };
  const { error } = await supabase.rpc("record_bank_deposit", {
    p_node: node,
    p_amount_minor: amount,
    p_slip_no: slip,
    p_slip_path: path,
  });
  if (error) return { failure: cashErrorFrom(error.message, error.hint), saved: false };
  revalidatePath("/cash");
  return { failure: null, saved: true };
}
