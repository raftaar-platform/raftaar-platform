"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";

const back = (msg: string): never => redirect(`/admin/rewards?${new URLSearchParams({ msg })}`);

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Admin: create a seller or rider challenge (T-075 slice 2). */
export async function createChallenge(fd: FormData): Promise<void> {
  const audience = fd.get("audience") === "RIDER" ? "RIDER" : "SELLER";
  const starts = String(fd.get("starts") ?? "");
  const ends = String(fd.get("ends") ?? "");
  const target = Number(fd.get("target"));
  const bonus = Number(fd.get("bonus"));
  if (!DATE.test(starts) || !DATE.test(ends)) back("Pick a start and an end date.");
  if (!Number.isInteger(target) || !Number.isInteger(bonus))
    back("Target and bonus must be whole numbers.");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("create_reward_challenge", {
    p_audience: audience,
    p_title_en: String(fd.get("title_en") ?? ""),
    p_title_ur: String(fd.get("title_ur") ?? ""),
    p_target: target,
    p_bonus: bonus,
    p_starts: starts,
    p_ends: ends,
  });
  revalidatePath("/admin/rewards");
  if (error) {
    back(
      error.message.includes("ENDS_IN_PAST")
        ? "The end date has passed."
        : error.message.includes("FORBIDDEN")
          ? "Only admins can create challenges."
          : "Check the form: titles 3–80 letters, target 1–10,000, bonus 1–5,000, at most 92 days.",
    );
  }
  back("Challenge created. Bonuses are added hourly to everyone who reaches the target.");
}

/** Admin: cancel a challenge (no new bonuses; bonuses already added stay). */
export async function cancelChallenge(fd: FormData): Promise<void> {
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) back("Not found.");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("cancel_reward_challenge", { p_id: id });
  revalidatePath("/admin/rewards");
  back(error ? "Only admins can cancel." : data ? "Challenge cancelled." : "Already cancelled.");
}
