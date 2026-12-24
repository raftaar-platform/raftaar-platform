"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const done = (r: string): never => {
  revalidatePath("/admin/wallets");
  redirect(`/admin/wallets?r=${encodeURIComponent(r)}`);
};

async function call(fn: string, args: Record<string, unknown>): Promise<never> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  return done(error ? "failed" : String(data ?? "failed"));
}

/** Hub manager (or finance) asks for a temporary unlock until midnight. */
export async function requestUnlock(form: FormData): Promise<void> {
  const rider = String(form.get("rider") ?? "");
  if (!UUID.test(rider)) done("failed");
  await call("request_wallet_unlock", {
    p_rider: rider,
    p_reason: String(form.get("reason") ?? "").trim(),
  });
}

export async function decideUnlock(form: FormData): Promise<void> {
  const id = String(form.get("override") ?? "");
  if (!UUID.test(id)) done("failed");
  await call("decide_wallet_unlock", { p_override: id, p_approve: form.get("approve") === "yes" });
}

export async function lockWallet(form: FormData): Promise<void> {
  const rider = String(form.get("rider") ?? "");
  if (!UUID.test(rider)) done("failed");
  await call("lock_rider_wallet", {
    p_rider: rider,
    p_reason: String(form.get("reason") ?? "").trim(),
  });
}

export async function releaseLock(form: FormData): Promise<void> {
  const rider = String(form.get("rider") ?? "");
  if (!UUID.test(rider)) done("failed");
  const reason = String(form.get("reason") ?? "").trim();
  await call("release_rider_lock", { p_rider: rider, p_reason: reason || null });
}
