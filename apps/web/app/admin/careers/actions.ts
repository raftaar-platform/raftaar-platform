"use server";

import { redirect } from "next/navigation";
import { lines, SLUG } from "../../../lib/public/careers";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const KINDS = ["rider", "hub_staff", "outlet_partner", "hub_partner", "office"];
const WORK = ["job", "freelance", "job_or_freelance", "partner"];
const PATHS = ["", "/apply/rider", "/apply/outlet", "/apply/hub"];

function back(params: Record<string, string>): never {
  redirect(`/admin/careers?${new URLSearchParams(params).toString()}`);
}

/** Shortlist, reject or mark hired. */
export async function reviewApplication(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!UUID.test(id) || !["SHORTLISTED", "REJECTED", "HIRED"].includes(status))
    back({ error: "bad_request" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("review_job_application", {
    p_id: id,
    p_status: status,
    p_note: String(form.get("note") ?? "").trim() || null,
  });
  back(error ? { error: "failed" } : { ok: "reviewed" });
}

/** Create (no id) or change an opening. Eligibility: one line per item. */
export async function saveOpening(form: FormData): Promise<void> {
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const id = s("id");
  if (
    (id && !UUID.test(id)) ||
    !SLUG.test(s("slug")) ||
    !KINDS.includes(s("role_kind")) ||
    !WORK.includes(s("work_type")) ||
    !PATHS.includes(s("apply_path"))
  )
    back({ error: "bad_request" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_job_opening", {
    p_id: id || null,
    p_slug: s("slug"),
    p_role_kind: s("role_kind"),
    p_work_type: s("work_type"),
    p_title_en: s("title_en"),
    p_title_ur: s("title_ur"),
    p_summary_en: s("summary_en"),
    p_summary_ur: s("summary_ur"),
    p_eligibility_en: lines(s("eligibility_en")),
    p_eligibility_ur: lines(s("eligibility_ur")),
    p_apply_path: s("apply_path") || null,
    p_active: form.get("active") === "on",
    p_sort: Number(s("sort")) || 100,
  });
  back(error ? { error: "failed" } : { ok: "saved" });
}
