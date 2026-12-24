"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";

/** Result codes from apply_rider_referral_code, shown on the page in the rider's language. */
const KNOWN = new Set(["ok", "code", "already", "too_late", "self", "ring", "cap"]);

export async function applyRiderCode(fd: FormData): Promise<void> {
  const lang = fd.get("lang") === "en" ? "en" : "ur";
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("apply_rider_referral_code", {
    p_code: String(fd.get("code") ?? ""),
  });
  revalidatePath("/rider/refer");
  const r = error ? "error" : String(data);
  redirect(`/rider/refer?${new URLSearchParams({ lang, r: KNOWN.has(r) ? r : "error" })}`);
}
