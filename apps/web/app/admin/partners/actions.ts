"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const KNOWN = [
  "ADMIN_ONLY",
  "REASON_REQUIRED",
  "BAD_NODE_CODE",
  "NODE_CODE_TAKEN",
  "CODE_MUST_BE_AFTER_EXISTING_HUB",
  "NO_HUB_IN_CITY",
  "NOT_YOUR_OWN",
];

function back(params: Record<string, string>): never {
  redirect(`/admin/partners?${new URLSearchParams(params).toString()}`);
}

/** Approve (creates the outlet / hub and the staff login) or reject with a reason. */
export async function reviewPartner(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const approve = form.get("decision") === "approve";
  const code = String(form.get("code") ?? "").trim();
  const reason = String(form.get("reason") ?? "").trim();
  if (!UUID.test(id)) back({ error: "bad_request" });
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("review_partner_application", {
    p_id: id,
    p_approve: approve,
    p_node_code: approve ? code : null,
    p_reason: approve ? null : reason,
  });
  if (error) back({ error: KNOWN.find((k) => error.message.includes(k)) ?? "failed" });
  const r = (data ?? {}) as { ref?: string; node_code?: string };
  back({ ok: approve ? "approved" : "rejected", ref: r.ref ?? "", code: r.node_code ?? "" });
}
