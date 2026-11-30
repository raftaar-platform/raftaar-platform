"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

const DECISIONS = ["approve", "changes", "reject"] as const;
const TIERS = ["A", "B", "C"] as const;

function back(params: Record<string, string>): never {
  redirect(`/admin/kyc?${new URLSearchParams(params).toString()}`);
}

/** Admin decision on a seller's KYC. The database checks the role, the state and the reason. */
export async function reviewSeller(form: FormData): Promise<void> {
  const seller = String(form.get("seller") ?? "");
  const decision = String(form.get("decision") ?? "");
  const tier = String(form.get("tier") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (
    !/^[0-9a-f-]{36}$/.test(seller) ||
    !DECISIONS.includes(decision as (typeof DECISIONS)[number])
  ) {
    back({ error: "bad_request" });
  }
  if (decision === "approve" && !TIERS.includes(tier as (typeof TIERS)[number]))
    back({ error: "tier" });
  if (decision !== "approve" && note.length < 5) back({ error: "reason" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("review_seller_kyc", {
    p_seller: seller,
    p_decision: decision,
    p_tier: decision === "approve" ? tier : null,
    p_note: note || null,
  });
  if (error) back({ error: error.message.includes("ADMIN_ONLY") ? "admin_only" : "failed" });
  back({ ok: decision });
}

export async function approvePayoutChange(form: FormData): Promise<void> {
  const seller = String(form.get("seller") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(seller)) back({ error: "bad_request" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("approve_seller_payout_change", { p_seller: seller });
  if (error) back({ error: "failed" });
  back({ ok: "payout" });
}
