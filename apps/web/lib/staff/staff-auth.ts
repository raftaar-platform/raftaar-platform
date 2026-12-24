/**
 * Staff two-step login (T-051, FL-01). The database is the real guard: admin, super_admin
 * and finance roles only count in a session verified with an authenticator app (aal2).
 * These helpers send staff to the 2FA screen so they are never left facing a bare refusal.
 */
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  DEVICE_COOKIE,
  deviceLabel,
  isDeviceKey,
  parseDeviceStatus,
  safeDeviceNext,
} from "./staff-device";
import type { supabaseServer } from "../supabase/server";

type Client = Awaited<ReturnType<typeof supabaseServer>>;

export type StaffMfaStatus = "none" | "required" | "verified";

const STATUSES: readonly StaffMfaStatus[] = ["none", "required", "verified"];

/** Anything unexpected counts as "none": the database still refuses staff actions. */
export function parseMfaStatus(v: unknown): StaffMfaStatus {
  return STATUSES.includes(v as StaffMfaStatus) ? (v as StaffMfaStatus) : "none";
}

/** Only internal staff pages may be a return address, so the link cannot send people away. */
export const STAFF_HOME = "/admin";
export function safeStaffNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(admin|finance)(\/[a-z0-9-]*)*$/.test(s) ? s : STAFF_HOME;
}

export async function staffMfaStatus(supabase: Client): Promise<StaffMfaStatus> {
  const { data, error } = await supabase.rpc("my_staff_mfa_status");
  return error ? "none" : parseMfaStatus(data);
}

/** For staff pages: signed in, and 2FA done when the person's role needs it. */
export async function requireVerifiedStaff(supabase: Client, here: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if ((await staffMfaStatus(supabase)) === "required") {
    redirect(`/staff/2fa?${new URLSearchParams({ next: safeStaffNext(here) }).toString()}`);
  }
  await requireStaffDevice(supabase, here);
}

/**
 * Device binding (T-053): staff may work only from registered devices. No cookie yet -> the
 * /staff/device route makes one and registers it. A revoked or extra device -> blocked page.
 * People without a staff role always pass (the database answers 'ok').
 */
export async function requireStaffDevice(supabase: Client, here: string): Promise<void> {
  const key = (await cookies()).get(DEVICE_COOKIE)?.value;
  const next = safeDeviceNext(here);
  if (!isDeviceKey(key)) redirect(`/staff/device?${new URLSearchParams({ next }).toString()}`);
  const ua = (await headers()).get("user-agent");
  const { data, error } = await supabase.rpc("check_my_device", {
    p_key: key,
    p_label: deviceLabel(ua),
  });
  // Until the database part is deployed the function does not exist yet: do not lock staff out.
  if (error?.code === "PGRST202") return;
  const status = error ? null : parseDeviceStatus(data);
  if (status !== "ok") redirect(`/staff/device/blocked?why=${status ?? "error"}`);
}
