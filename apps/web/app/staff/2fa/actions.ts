"use server";

import { redirect } from "next/navigation";
import { isLang } from "../../../lib/staff/login-text";
import { safeStaffNext } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

/** Checks the authenticator code; on success the session is upgraded to two-step (aal2). */
export async function verifyStaffCode(form: FormData): Promise<void> {
  const lang = isLang(form.get("lang")) ? String(form.get("lang")) : "ur";
  const next = safeStaffNext(form.get("next"));
  const factorId = String(form.get("factor") ?? "");
  const code = String(form.get("code") ?? "").trim();
  const back = (error: string): never =>
    redirect(`/staff/2fa?${new URLSearchParams({ lang, next, error }).toString()}`);
  if (!/^[0-9a-f-]{36}$/.test(factorId) || !/^[0-9]{6}$/.test(code)) back("code");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) back(error.status === 429 ? "busy" : "wrong");
  redirect(next);
}
