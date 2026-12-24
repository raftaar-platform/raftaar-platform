"use server";

import { loginCodeInput, loginEmailInput } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { safeSellerNext } from "../../lib/staff/login-next";
import { isLang } from "../../lib/staff/login-text";
import { staffMfaStatus } from "../../lib/staff/staff-auth";
import { supabaseServer } from "../../lib/supabase/server";

function back(params: Record<string, string>): never {
  redirect(`/login?${new URLSearchParams(params).toString()}`);
}

/**
 * Step 1: email a 6-digit code (Supabase makes it; our Brevo hook sends it).
 * "signin" never creates an account; "signup" creates one with the person's name.
 */
export async function sendCode(form: FormData): Promise<void> {
  const lang = isLang(form.get("lang")) ? String(form.get("lang")) : "ur";
  const next = safeSellerNext(form.get("next"));
  const nx: Record<string, string> = next ? { next } : {};
  const mode = form.get("mode") === "signup" ? "signup" : "signin";
  const name = String(form.get("name") ?? "")
    .trim()
    .slice(0, 120);
  const parsed = loginEmailInput.safeParse({ email: form.get("email") });
  if (!parsed.success) back({ lang, mode, name, error: "email", ...nx });
  if (mode === "signup" && name.length < 2)
    back({ lang, mode, email: parsed.data.email, error: "name", ...nx });
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: mode === "signup",
      data: mode === "signup" ? { locale: lang, full_name: name } : { locale: lang },
    },
  });
  if (error) {
    const kind =
      error.status === 429
        ? "busy"
        : mode === "signin" && (error.code === "otp_disabled" || error.status === 422)
          ? "noaccount"
          : "failed";
    back({ lang, mode, email: parsed.data.email, error: kind, ...nx });
  }
  back({ lang, step: "code", email: parsed.data.email, ...nx });
}

/** Step 2: check the code; on success the session cookie is set and the person goes in. */
export async function verifyCode(form: FormData): Promise<void> {
  const lang = isLang(form.get("lang")) ? String(form.get("lang")) : "ur";
  const next = safeSellerNext(form.get("next"));
  const parsed = loginCodeInput.safeParse({ email: form.get("email"), code: form.get("code") });
  const email = String(form.get("email") ?? "");
  if (!parsed.success)
    back({ lang, step: "code", email, error: "code", ...(next ? { next } : {}) });
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.code,
    type: "email",
  });
  if (error)
    back({
      lang,
      step: "code",
      email,
      error: error.status === 429 ? "busy" : "wrong",
      ...(next ? { next } : {}),
    });
  // Admin and finance staff finish with their authenticator app (T-051).
  if ((await staffMfaStatus(supabase)) === "required") redirect(`/staff/2fa?lang=${lang}`);
  // Counter agents go to the counter (T-059); hub staff to their hub desk (T-111).
  const {
    data: { user: me },
  } = await supabase.auth.getUser();
  const { data: counterRole } = await supabase
    .from("role_assignments")
    .select("id")
    .eq("profile_id", me?.id ?? "")
    .eq("role", "counter_agent")
    .is("revoked_at", null)
    .limit(1);
  if (Array.isArray(counterRole) && counterRole.length > 0) redirect(`/counter?lang=${lang}`);
  const { data: hubs } = await supabase.rpc("my_hub_nodes");
  if (Array.isArray(hubs) && hubs.length > 0) redirect(`/hub?lang=${lang}`);
  // Riders go to their run (T-112).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: rider } = await supabase
      .from("riders")
      .select("profile_id")
      .eq("profile_id", user.id)
      .maybeSingle();
    if (rider) redirect(`/rider?lang=${lang}`);
  }
  redirect(next || "/seller");
}

export async function signOut(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}
