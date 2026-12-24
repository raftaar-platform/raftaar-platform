"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isSopCardId } from "../../../lib/staff/sop-cards";
import { supabaseServer } from "../../../lib/supabase/server";

/** A trainer records a hands-on check result (T-200). */
export async function recordCheck(form: FormData): Promise<void> {
  const profile = String(form.get("profile") ?? "");
  const card = String(form.get("card") ?? "");
  let r = "failed";
  if (/^[0-9a-f-]{36}$/.test(profile) && isSopCardId(card)) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.rpc("record_training_check", {
      p_profile: profile,
      p_card: card,
      p_passed: form.get("passed") === "yes",
      p_notes: String(form.get("notes") ?? "").slice(0, 500) || null,
    });
    r = error ? "failed" : String(data);
  }
  revalidatePath("/admin/training");
  redirect(`/admin/training?r=${encodeURIComponent(r)}`);
}
