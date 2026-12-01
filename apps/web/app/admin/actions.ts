"use server";

import { loginEmailInput } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { isInvitableRole } from "../../lib/admin-data";
import { supabaseServer } from "../../lib/supabase/server";

function back(params: Record<string, string>): never {
  redirect(`/admin?${new URLSearchParams(params).toString()}`);
}

/** Invites a staff member by email. The database allows only super admins (with 2FA). */
export async function inviteStaff(form: FormData): Promise<void> {
  const email = loginEmailInput.safeParse({ email: form.get("email") });
  const role = form.get("role");
  if (!email.success || !isInvitableRole(role)) back({ error: "invite_input" });
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("invite_staff", {
    p_email: email.data.email,
    p_role: role,
  });
  if (error) back({ error: error.message.includes("SUPER_ADMIN_ONLY") ? "super_only" : "failed" });
  back({ ok: data === "granted" ? "granted" : "invited" });
}
