"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

/** Put a dead-letter job back in the queue (T-070). The database checks admin + reason and audits. */
export async function retryJob(form: FormData): Promise<void> {
  const id = Number(form.get("job"));
  const reason = String(form.get("reason") ?? "").trim();
  if (!Number.isInteger(id) || id < 1) redirect("/admin/jobs?msg=not_dead");
  if (reason.length < 3 || reason.length > 300) redirect("/admin/jobs?msg=reason");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("admin_retry_job", { p_job: id, p_reason: reason });
  if (error)
    redirect(`/admin/jobs?msg=${error.message.includes("NOT_A_DEAD_JOB") ? "not_dead" : "failed"}`);
  redirect("/admin/jobs?msg=retried");
}
