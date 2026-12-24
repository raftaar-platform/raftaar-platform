import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { StaffList } from "../../../components/admin/StaffList";
import { Banner } from "../../../components/ui/Feedback";
import { parseStaffList, STAFF_MESSAGES } from "../../../lib/staff/staff-admin";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Staff", robots: { index: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** Staff management (T-053): admins view; only super admins change anything. */
export default async function StaffPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/staff");
  const sp = await searchParams;
  const msg = one(sp.msg) as keyof typeof STAFF_MESSAGES;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data, error }, { data: mine }] = await Promise.all([
    supabase.rpc("admin_staff_list"),
    supabase
      .from("role_assignments")
      .select("role")
      .eq("profile_id", user?.id ?? "")
      .eq("role", "super_admin")
      .is("revoked_at", null),
  ]);
  // Only decides which buttons to show; the database refuses non-super-admins anyway.
  const isSuper = Array.isArray(mine) && mine.length > 0;
  const staff = error ? [] : parseStaffList(data);
  const ok = ["role", "device", "twofa", "deactivated"].includes(msg);

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 24 }}>
        <p>
          <Link href="/admin" className="rx-link">
            ← Admin
          </Link>
        </p>
        <h1 className="rx-h2">Staff</h1>
        <p className="rx-field__hint">
          Each staff member may use up to 3 registered devices (riders: 1). Every change needs a
          reason and is kept in the audit log. To add staff, use the invite form on the admin home.
        </p>
        {msg && STAFF_MESSAGES[msg] ? (
          <Banner tone={ok ? "success" : "danger"}>{STAFF_MESSAGES[msg]}</Banner>
        ) : null}
        {error ? <Banner tone="danger">Only admins can see the staff list.</Banner> : null}
        <StaffList staff={staff} canManage={isSuper} />
      </main>
      <SiteFooter />
    </>
  );
}
