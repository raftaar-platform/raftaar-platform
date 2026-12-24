"use server";

import { loginEmailInput } from "@raftaar/schemas";
import { redirect } from "next/navigation";
import { isInvitableRole } from "../../lib/admin/admin-data";
import { supabaseServer } from "../../lib/supabase/server";

function back(params: Record<string, string>): never {
  redirect(`/admin?${new URLSearchParams(params).toString()}`);
}

/** Withdraws an invite that has not been accepted (e.g. a mistyped email). Super admin only. */
export async function cancelInvite(form: FormData): Promise<void> {
  const id = String(form.get("invite") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) back({ error: "failed" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("cancel_staff_invite", { p_invite: id });
  if (error) back({ error: error.message.includes("SUPER_ADMIN_ONLY") ? "super_only" : "failed" });
  back({ ok: "cancelled" });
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

const PICKUP_STEPS = ["SCHEDULED", "COLLECTED", "CANCELLED"] as const;

/** Moves a pickup request one step (admin with 2FA; the database checks the order of steps). */
export async function setPickupStatus(form: FormData): Promise<void> {
  const id = String(form.get("pickup") ?? "");
  const status = String(form.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id) || !(PICKUP_STEPS as readonly string[]).includes(status))
    back({ error: "failed" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_pickup_status", { p_pickup: id, p_status: status });
  if (error) back({ error: error.message.includes("BAD_STEP") ? "pickup_step" : "failed" });
  back({ ok: `pickup_${status.toLowerCase()}` });
}

/** Sends the invite email again (T-114). Super admin only; at most every 10 minutes, 5 times. */
export async function resendInvite(form: FormData): Promise<void> {
  const id = String(form.get("invite") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) back({ error: "failed" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("resend_staff_invite", { p_invite: id });
  if (error) {
    const m = error.message;
    back({
      error: m.includes("SUPER_ADMIN_ONLY")
        ? "super_only"
        : m.includes("SENT_RECENTLY")
          ? "sent_recently"
          : m.includes("TOO_MANY_SENDS")
            ? "too_many_sends"
            : m.includes("NOT_OPEN")
              ? "not_open"
              : "failed",
    });
  }
  back({ ok: "resent" });
}

/** Gives a pickup to a rider (T-063). Admin, or hub staff at the rider's hub; the database checks. */
export async function assignPickupRider(form: FormData): Promise<void> {
  const id = String(form.get("pickup") ?? "");
  const rider = String(form.get("rider") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f-]{36}$/.test(rider))
    back({ error: "pickup_rider" });
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("assign_pickup_rider", { p_pickup: id, p_rider: rider });
  if (error) {
    const m = error.message;
    back({
      error: m.includes("PICKUP_STARTED")
        ? "pickup_started"
        : m.includes("RIDER_NOT_ACTIVE")
          ? "pickup_rider"
          : m.includes("PICKUP_CLOSED")
            ? "pickup_step"
            : "failed",
    });
  }
  back({ ok: "pickup_assigned" });
}
