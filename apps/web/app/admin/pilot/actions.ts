"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

const str = (f: FormData, k: string, max: number) =>
  String(f.get(k) ?? "")
    .trim()
    .slice(0, max);

/** Adds a pilot seller by the email they will sign up with (T-201). */
export async function addPilot(form: FormData): Promise<void> {
  const supabase = await supabaseServer();
  const city = str(form, "city", 36);
  const { data, error } = await supabase.rpc("add_pilot_seller", {
    p_email: str(form, "email", 200),
    p_business: str(form, "business", 120),
    p_phone: str(form, "phone", 20) || null,
    p_city: /^[0-9a-f-]{36}$/.test(city) ? city : null,
    p_notes: str(form, "notes", 500) || null,
  });
  revalidatePath("/admin/pilot");
  redirect(`/admin/pilot?r=${encodeURIComponent(error ? "failed" : String(data))}`);
}

export async function removePilot(form: FormData): Promise<void> {
  const id = str(form, "id", 36);
  const supabase = await supabaseServer();
  const { data, error } = /^[0-9a-f-]{36}$/.test(id)
    ? await supabase.rpc("remove_pilot_seller", { p_id: id })
    : { data: null, error: true };
  revalidatePath("/admin/pilot");
  redirect(`/admin/pilot?r=${error ? "failed" : data === "ok" ? "removed" : "failed"}`);
}
