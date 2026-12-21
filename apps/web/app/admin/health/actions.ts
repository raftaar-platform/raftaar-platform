"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

/** Force a test alert so admins can see the email arrive (T-150). */
export async function sendTestAlert(): Promise<void> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("send_test_alert");
  revalidatePath("/admin/health");
  redirect(`/admin/health?r=${error ? "failed" : String(data)}`);
}
