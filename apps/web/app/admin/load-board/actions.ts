"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

/** Issue (or reissue) a carrier's personal board link. The token is returned once and never stored. */
export async function issueLink(operator: string): Promise<{ token: string } | { error: string }> {
  if (!UUID.test(operator)) return { error: "Choose a carrier." };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("issue_board_link", { p_operator: operator });
  if (error) return { error: "Only admins can issue board links." };
  if (data === "not_found") return { error: "Choose an active carrier." };
  revalidatePath("/admin/load-board");
  return { token: String(data) };
}

export async function revokeLink(operator: string): Promise<string | null> {
  if (!UUID.test(operator)) return "Choose a carrier.";
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("revoke_board_link", { p_operator: operator });
  revalidatePath("/admin/load-board");
  return error ? "Only admins can close board links." : data === "ok" ? null : "No open link.";
}
