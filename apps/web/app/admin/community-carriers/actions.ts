"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

function back(params: Record<string, string>): never {
  redirect(`/admin/community-carriers?${new URLSearchParams(params).toString()}`);
}

const errorFor = (m: string): string =>
  m.includes("ADMIN_ONLY")
    ? "admin_only"
    : m.includes("OWN_APPLICATION")
      ? "own"
      : m.includes("NOT_PENDING")
        ? "decided"
        : m.includes("REASON_REQUIRED")
          ? "reason"
          : "failed";

/** Approve (grants the community_carrier role at the start city's hub) or reject with a reason. */
export async function reviewCommunityCarrier(form: FormData): Promise<void> {
  const app = String(form.get("application") ?? "");
  const approve = form.get("decision") === "approve";
  const reason = String(form.get("reason") ?? "").trim();
  if (!UUID.test(app)) back({ error: "failed" });
  if (!approve && reason.length < 5) back({ error: "reason" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("review_community_carrier", {
    p_application: app,
    p_approve: approve,
    p_reason: approve ? null : reason,
  });
  if (error) back({ error: errorFor(error.message) });
  back({ ok: approve ? "approved" : "rejected" });
}
