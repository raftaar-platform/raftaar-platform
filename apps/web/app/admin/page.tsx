import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { Field, Input } from "../../components/ui/Field";
import { INVITABLE_ROLES, parseOverview } from "../../lib/admin-data";
import { requireVerifiedStaff } from "../../lib/staff-auth";
import { supabaseServer } from "../../lib/supabase/server";
import { inviteStaff } from "./actions";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const MESSAGES: Record<string, { tone: "success" | "danger"; text: string }> = {
  invited: {
    tone: "success",
    text: "Invite saved. The role is given when they create their account.",
  },
  granted: { tone: "success", text: "They already had an account, so the role is active now." },
  invite_input: { tone: "danger", text: "Enter a valid email and choose a role." },
  super_only: { tone: "danger", text: "Only a super admin can invite staff." },
  failed: { tone: "danger", text: "Something went wrong. Please try again." },
};

interface InviteRow {
  email: string;
  role: string;
  created_at: string;
  accepted_at: string | null;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" });

export default async function AdminHome({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin");
  const [overview, invites] = await Promise.all([
    supabase.rpc("admin_overview"),
    supabase
      .from("staff_invites")
      .select("email, role, created_at, accepted_at")
      .is("cancelled_at", null)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const sp = await searchParams;
  const msg = MESSAGES[one(sp.ok) || one(sp.error)];

  if (overview.error) {
    return (
      <>
        <SiteHeader />
        <main className="rx-container rx-section">
          <Banner tone="danger">This page is for Raftaar Express admins only.</Banner>
        </main>
        <SiteFooter />
      </>
    );
  }
  const o = parseOverview(overview.data);
  const rows = (invites.data ?? []) as InviteRow[];

  const tiles = [
    {
      label: "Waiting for review",
      value: o.kyc_waiting,
      href: "/admin/kyc",
      alert: o.kyc_overdue > 0,
    },
    { label: "Over 24 hours", value: o.kyc_overdue, href: "/admin/kyc", alert: o.kyc_overdue > 0 },
    {
      label: "Payout changes to approve",
      value: o.payout_changes,
      href: "/admin/kyc",
      alert: o.payout_changes > 0,
    },
    { label: "Approved sellers", value: o.sellers_approved, href: null, alert: false },
    { label: "All seller applications", value: o.sellers_total, href: null, alert: false },
    { label: "Open staff invites", value: o.invites_open, href: "#staff", alert: false },
  ];

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section rx-admin">
        <h1 className="rx-h2">Admin</h1>
        <p className="rx-lead">Today at a glance. Every action is recorded with your name.</p>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

        <div className="rx-admin__tiles">
          {tiles.map((t) => {
            const body = (
              <>
                <span className="rx-admin__value">{t.value}</span>
                <span className="rx-admin__label">{t.label}</span>
              </>
            );
            const cls = `rx-admin__tile${t.alert ? " rx-admin__tile--alert" : ""}`;
            return t.href ? (
              <Link key={t.label} href={t.href} className={cls}>
                {body}
              </Link>
            ) : (
              <div key={t.label} className={cls}>
                {body}
              </div>
            );
          })}
        </div>

        <nav className="rx-admin__nav" aria-label="Admin sections">
          <Link href="/admin/kyc" className="rx-btn rx-btn--primary">
            Seller review queue
          </Link>
          <span className="rx-admin__soon">Bookings, riders, finance: coming with their tasks</span>
        </nav>

        <section id="staff" className="rx-card rx-admin__staff">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Staff
          </h2>
          <p className="rx-lead" style={{ fontSize: 15 }}>
            Invite by email. The person creates an account with that email at /login (the New seller
            tab) and the role is given automatically. Admin and finance need two-step sign-in.
          </p>
          <form action={inviteStaff} className="rx-admin__invite">
            <Field id="email" label="Email">
              <Input id="email" type="email" inputMode="email" autoComplete="off" required />
            </Field>
            <Field id="role" label="Role">
              <select id="role" name="role" className="rx-input" required defaultValue="admin">
                {INVITABLE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </Field>
            <button type="submit" className="rx-btn rx-btn--primary">
              Send invite
            </button>
          </form>
          {rows.length ? (
            <table className="rx-admin__table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Invited</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.email}-${r.role}-${r.created_at}`}>
                    <td className="rx-ltr">{r.email}</td>
                    <td>{r.role.replace("_", " ")}</td>
                    <td>{day(r.created_at)}</td>
                    <td>{r.accepted_at ? `Joined ${day(r.accepted_at)}` : "Waiting"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
