"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const CODES = [
  "MAKER_CHECKER",
  "MONTH_NOT_OVER",
  "MORE_THAN_OWED",
  "NOTHING_OWED",
  "NOT_APPROVED",
  "NOT_A_PARTNER_NODE",
  "NOT_A_PENDING_SHORTAGE",
  "NOT_DRAFT",
  "NOT_FOUND",
  "PROOF_REQUIRED",
  "FINANCE_ONLY",
];
const done = (r: string): never => {
  revalidatePath("/admin/settlements");
  redirect(`/admin/settlements?r=${encodeURIComponent(r)}`);
};

async function call(fn: string, args: Record<string, unknown>): Promise<never> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(fn, args);
  if (!error) return done("ok");
  return done(CODES.find((c) => error.message.includes(c)) ?? "failed");
}

/** Finance (maker): the month's statement for one partner node. */
export async function createStatement(form: FormData): Promise<void> {
  const node = String(form.get("node") ?? "");
  const month = String(form.get("month") ?? "");
  if (!UUID.test(node) || !/^\d{4}-\d{2}$/.test(month)) done("failed");
  await call("create_partner_statement", { p_node: node, p_month: `${month}-01` });
}

/** Finance (checker): not the person who made the statement. */
export async function approveStatement(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) done("failed");
  await call("approve_partner_payout", { p_id: id });
}

/** Finance (payer): not the approver. */
export async function payStatement(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const txn = String(form.get("txn") ?? "")
    .trim()
    .toUpperCase();
  const last4 = String(form.get("last4") ?? "")
    .trim()
    .toUpperCase();
  if (!UUID.test(id) || !/^[A-Z0-9-]{4,40}$/.test(txn) || !/^[0-9A-Z]{4}$/.test(last4))
    done("PROOF_REQUIRED");
  await call("mark_partner_payout_paid", { p_id: id, p_bank_txn: txn, p_payee_last4: last4 });
}

/** Finance: recover a day-close shortage from the partner's commission. */
export async function recoverShort(form: FormData): Promise<void> {
  const id = String(form.get("close") ?? "");
  if (!UUID.test(id)) done("failed");
  await call("recover_cash_short", {
    p_close: id,
    p_note: String(form.get("note") ?? "").trim() || null,
  });
}
