"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

function back(params: Record<string, string>): never {
  redirect(`/admin/riders?${new URLSearchParams(params).toString()}`);
}

const errorFor = (m: string): string =>
  m.includes("NOT_A_REVIEWER")
    ? "not_reviewer"
    : m.includes("DOCS") || m.includes("REQUIRED") || m.includes("check_violation")
      ? "docs"
      : "failed";

/** Verify or reject one rider document (T-073 review, T-126 screen). */
export async function reviewRiderDoc(form: FormData): Promise<void> {
  const doc = String(form.get("doc") ?? "");
  const approve = form.get("decision") === "approve";
  const reason = String(form.get("reason") ?? "").trim();
  if (!UUID.test(doc)) back({ error: "bad_request" });
  if (!approve && reason.length < 5) back({ error: "reason" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("review_rider_document", {
    p_doc: doc,
    p_approve: approve,
    p_reason: approve ? null : reason,
  });
  if (error) back({ error: errorFor(error.message) });
  back({ ok: approve ? "verified" : "rejected" });
}

/** Turn a rider on once every required document is verified (the database enforces it). */
export async function activateRider(form: FormData): Promise<void> {
  const rider = String(form.get("rider") ?? "");
  if (!UUID.test(rider)) back({ error: "bad_request" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_rider_active", { p_rider: rider, p_active: true });
  if (error) back({ error: errorFor(error.message) });
  back({ ok: "active" });
}
