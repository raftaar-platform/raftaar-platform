"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

/** Saves the daily KPI and incident review for a day (T-203). */
export async function saveReview(form: FormData): Promise<void> {
  const day = String(form.get("day") ?? "");
  let r = "failed";
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("record_daily_review", {
      p_day: day,
      p_notes: String(form.get("notes") ?? "").slice(0, 2000) || null,
      p_actions: String(form.get("actions") ?? "").slice(0, 2000) || null,
    });
    r = error ? "failed" : String(data);
  }
  revalidatePath("/admin/pilot-review");
  redirect(`/admin/pilot-review?r=${encodeURIComponent(r)}`);
}
