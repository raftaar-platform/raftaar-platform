/**
 * Where a signed-in person belongs (T-116): one place for login and the "My account" link.
 * The database still decides what each person may do; this only picks the start page.
 */
import { staffMfaStatus } from "./staff-auth";
import type { supabaseServer } from "./supabase/server";

type Client = Awaited<ReturnType<typeof supabaseServer>>;

export type Home = "/staff/2fa" | "/admin" | "/counter" | "/hub" | "/rider" | "/seller";

/** Pure: the start page for a set of active roles (unit tested). */
export function homeForRoles(roles: readonly string[], isRider: boolean): Home {
  if (roles.some((r) => r === "super_admin" || r === "admin" || r === "finance")) return "/admin";
  if (roles.includes("counter_agent")) return "/counter";
  if (roles.includes("hub_manager") || roles.includes("hub_staff")) return "/hub";
  if (isRider || roles.includes("rider")) return "/rider";
  return "/seller";
}

export async function homePath(supabase: Client): Promise<Home> {
  if ((await staffMfaStatus(supabase)) === "required") return "/staff/2fa";
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "/seller";
  const [{ data: roles }, { data: rider }] = await Promise.all([
    supabase
      .from("role_assignments")
      .select("role")
      .eq("profile_id", user.id)
      .is("revoked_at", null),
    supabase.from("riders").select("profile_id").eq("profile_id", user.id).maybeSingle(),
  ]);
  const list = (Array.isArray(roles) ? roles : []).map((r) =>
    String((r as { role?: unknown }).role ?? ""),
  );
  return homeForRoles(list, Boolean(rider));
}
