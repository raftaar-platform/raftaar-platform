"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/;
const done = (r: string, month = ""): never => {
  revalidatePath("/admin/carriers");
  redirect(`/admin/carriers?r=${encodeURIComponent(r)}${month ? `&month=${month}` : ""}`);
};
const rupees = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").replace(/[,\s]/g, "");
  if (s === "") return null;
  return /^\d{1,7}$/.test(s) ? Number(s) * 100 : -1;
};
const CODES = [
  "ADMIN_OR_FINANCE_ONLY",
  "OPERATOR_NOT_ACTIVE",
  "CORRIDOR_REQUIRED",
  "CONTRACT_TERMS",
  "NOT_FOUND",
];

/** Draft a carrier contract (T-149); a second person approves it. */
export async function saveContract(form: FormData): Promise<void> {
  const operator = String(form.get("operator") ?? "");
  const corridor = String(form.get("corridor") ?? "");
  const type = String(form.get("type") ?? "");
  if (!UUID.test(operator) || !["MONTHLY_HOLD", "PER_BOX", "PER_TRIP"].includes(type))
    done("failed");
  const from = String(form.get("from") ?? "");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_carrier_contract", {
    p_operator: operator,
    p_corridor: UUID.test(corridor) ? corridor : null,
    p_type: type,
    p_monthly_rent_minor: type === "MONTHLY_HOLD" ? rupees(form.get("rent")) : null,
    p_box_rate_minor: type === "PER_BOX" ? rupees(form.get("box")) : null,
    p_terms: String(form.get("terms") ?? "").trim() || null,
    p_valid_from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null,
    p_valid_to: null,
  });
  done(error ? (CODES.find((c) => error.message.includes(c)) ?? "failed") : "drafted");
}

export async function approveContract(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) done("failed");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("approve_carrier_contract", { p_contract: id });
  done(error ? "failed" : String(data));
}

export async function endContract(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const last = String(form.get("last") ?? "");
  if (!UUID.test(id)) done("failed");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("end_carrier_contract", {
    p_contract: id,
    p_last_day: /^\d{4}-\d{2}-\d{2}$/.test(last) ? last : null,
  });
  done(error ? "failed" : String(data));
}
