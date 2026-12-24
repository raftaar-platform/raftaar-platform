"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

const MSG: Record<string, string> = {
  ok: "Saved.",
  first_approval: "First approval saved. A second finance person must approve before it is paid.",
  same_person: "A different finance person must give the second approval.",
  note: "Write a note of at least 5 letters.",
  not_held: "This reward is no longer waiting.",
  not_found: "Not found.",
};

export async function decide(fd: FormData): Promise<void> {
  const referred = String(fd.get("referred") ?? "");
  if (!isUuid(referred)) redirect("/admin/referrals");
  const supabase = await supabaseServer();
  // T-074 (riders): the same form decides rider rewards.
  const fn = fd.get("kind") === "rider" ? "decide_rider_referral" : "decide_referral";
  const { data, error } = await supabase.rpc(fn, {
    p_referred: referred,
    p_approve: fd.get("approve") === "1",
    p_note: String(fd.get("note") ?? ""),
  });
  revalidatePath("/admin/referrals");
  const code = error ? "error" : String(data);
  redirect(
    `/admin/referrals?${new URLSearchParams({ msg: MSG[code] ?? "Only finance can decide." })}`,
  );
}
