"use server";

import { redirect } from "next/navigation";
import { staffErrorFrom } from "../../../lib/staff/staff-admin";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

function back(params: Record<string, string>): never {
  redirect(`/admin/staff?${new URLSearchParams(params).toString()}`);
}

async function run(rpc: string, args: Record<string, string>, ok: string): Promise<never> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(rpc, args);
  if (error) back({ msg: staffErrorFrom(error.message) });
  back({ msg: ok });
}

const input = (form: FormData, key: string) => {
  const id = String(form.get(key) ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  if (!UUID.test(id)) back({ msg: "not_found" });
  if (reason.length < 3 || reason.length > 300) back({ msg: "reason" });
  return { id, reason };
};

export async function revokeRole(form: FormData): Promise<void> {
  const { id, reason } = input(form, "assignment");
  await run("admin_revoke_staff_role", { p_assignment: id, p_reason: reason }, "role");
}

export async function revokeDevice(form: FormData): Promise<void> {
  const { id, reason } = input(form, "device");
  await run("admin_revoke_staff_device", { p_device: id, p_reason: reason }, "device");
}

export async function reset2fa(form: FormData): Promise<void> {
  const { id, reason } = input(form, "profile");
  await run("admin_reset_staff_2fa", { p_profile: id, p_reason: reason }, "twofa");
}

export async function deactivate(form: FormData): Promise<void> {
  const { id, reason } = input(form, "profile");
  await run("admin_deactivate_staff", { p_profile: id, p_reason: reason }, "deactivated");
}
