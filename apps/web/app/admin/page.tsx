import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "../login/actions";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { PickupQueue, type QueueRow } from "../../components/admin/PickupQueue";
import { type InviteRow, StaffSection } from "../../components/admin/StaffSection";
import { parseOverview } from "../../lib/admin/admin-data";
import { isSlot } from "../../lib/booking/parcels-list";
import { requireVerifiedStaff } from "../../lib/staff/staff-auth";
import { supabaseServer } from "../../lib/supabase/server";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const MESSAGES: Record<string, { tone: "success" | "danger"; text: string }> = {
  invited: {
    tone: "success",
    text: "Invite emailed. The role is given when they sign in with that email.",
  },
  resent: { tone: "success", text: "Invite email sent again. Ask them to check Spam too." },
  sent_recently: {
    tone: "danger",
    text: "An invite email went out less than 10 minutes ago. Please wait a little.",
  },
  too_many_sends: {
    tone: "danger",
    text: "This invite was emailed 5 times. Cancel it and invite again, or check the address.",
  },
  not_open: { tone: "danger", text: "This invite is no longer open. Refresh the page." },
  granted: { tone: "success", text: "They already had an account, so the role is active now." },
  cancelled: { tone: "success", text: "Invite withdrawn." },
  invite_input: { tone: "danger", text: "Enter a valid email and choose a role." },
  super_only: { tone: "danger", text: "Only a super admin can invite staff." },
  pickup_scheduled: { tone: "success", text: "Rider planned for this pickup." },
  pickup_assigned: {
    tone: "success",
    text: "Pickup given to the rider. It shows on their phone now.",
  },
  pickup_started: {
    tone: "danger",
    text: "The rider has already scanned parcels for this pickup, so it cannot move to another rider.",
  },
  pickup_rider: { tone: "danger", text: "Choose an active rider." },
  pickup_collected: { tone: "success", text: "Pickup marked as collected." },
  pickup_cancelled: { tone: "success", text: "Pickup request cancelled." },
  pickup_step: {
    tone: "danger",
    text: "That step is not allowed for this pickup. Refresh the page.",
  },
  failed: { tone: "danger", text: "Something went wrong. Please try again." },
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export default async function AdminHome({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin");
  const [overview, invites, pickups, complaints, riderRows] = await Promise.all([
    supabase.rpc("admin_overview"),
    supabase
      .from("staff_invites")
      .select("id, email, role, created_at, accepted_at")
      .is("cancelled_at", null)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("seller_pickups")
      .select(
        "id, ref, pickup_date, slot, address, phone, note, parcel_count, status, assigned_rider_id, sellers(business_name)",
      )
      .in("status", ["REQUESTED", "SCHEDULED"])
      .order("pickup_date")
      .order("slot")
      .limit(100),
    supabase.from("disputes").select("id", { count: "exact", head: true }).eq("status", "OPEN"),
    supabase.from("riders").select("profile_id, profiles(full_name)").eq("active", true).limit(200),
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
  const queue: QueueRow[] = (pickups.data ?? []).flatMap((p) => {
    const seller = p.sellers as { business_name?: string } | { business_name?: string }[] | null;
    const name = (Array.isArray(seller) ? seller[0] : seller)?.business_name ?? "";
    return isSlot(p.slot) && (p.status === "REQUESTED" || p.status === "SCHEDULED")
      ? [
          {
            id: p.id,
            ref: p.ref,
            seller: name,
            date: p.pickup_date,
            slot: p.slot,
            address: p.address,
            phone: p.phone,
            note: p.note,
            count: p.parcel_count,
            status: p.status,
            rider: p.assigned_rider_id ?? null,
          },
        ]
      : [];
  });

  const riders = (riderRows.data ?? []).map((r) => {
    const pr = r.profiles as { full_name?: string } | { full_name?: string }[] | null;
    return {
      id: r.profile_id as string,
      name: (Array.isArray(pr) ? pr[0] : pr)?.full_name ?? "Rider",
    };
  });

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
    { label: "Hub desk", value: "→", href: "/hub?lang=en", alert: false },
    { label: "Staff and devices", value: "→", href: "/admin/staff", alert: false },
    {
      label: "New complaints",
      value: complaints.count ?? 0,
      href: "/admin/complaints",
      alert: (complaints.count ?? 0) > 0,
    },
    {
      label: "Pickups to plan",
      value: queue.filter((q) => q.status === "REQUESTED").length,
      href: "#pickups",
      alert: queue.some((q) => q.status === "REQUESTED"),
    },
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
          <Link href="/admin/staff" className="rx-btn rx-btn--secondary">
            Staff and devices
          </Link>
          <Link href="/admin/partners" className="rx-btn rx-btn--secondary">
            Partner applications
          </Link>
          <Link href="/admin/careers" className="rx-btn rx-btn--secondary">
            Careers
          </Link>
          <Link href="/admin/pricing" className="rx-btn rx-btn--secondary">
            Pricing and tax
          </Link>
          <Link href="/admin/bank" className="rx-btn rx-btn--secondary">
            Bank matching
          </Link>
          <Link href="/admin/payouts" className="rx-btn rx-btn--secondary">
            Seller payouts
          </Link>
          <Link href="/admin/wallets" className="rx-btn rx-btn--secondary">
            Rider wallets
          </Link>
          <Link href="/admin/settlements" className="rx-btn rx-btn--secondary">
            Partner settlement
          </Link>
          <Link href="/admin/network" className="rx-btn rx-btn--secondary">
            Network
          </Link>
          <Link href="/admin/kpis" className="rx-btn rx-btn--secondary">
            KPIs
          </Link>
          <Link href="/admin/carriers" className="rx-btn rx-btn--secondary">
            Carriers
          </Link>
          <Link href="/admin/load-board" className="rx-btn rx-btn--secondary">
            Load board
          </Link>
          <Link href="/admin/fulfilment" className="rx-btn rx-btn--secondary">
            Fulfilment money
          </Link>
          <Link href="/admin/referrals" className="rx-btn rx-btn--secondary">
            Referrals
          </Link>
          <Link href="/admin/listings" className="rx-btn rx-btn--secondary">
            Listings
          </Link>
          <Link href="/admin/ratings" className="rx-btn rx-btn--secondary">
            Ratings
          </Link>
          <Link href="/admin/rewards" className="rx-btn rx-btn--secondary">
            Rewards
          </Link>
          <Link href="/admin/health" className="rx-btn rx-btn--secondary">
            System health
          </Link>
          <Link href="/admin/withholding" className="rx-btn rx-btn--secondary">
            Tax withheld
          </Link>
          <Link href="/admin/training" className="rx-btn rx-btn--secondary">
            Staff training
          </Link>
          <Link href="/admin/pilot" className="rx-btn rx-btn--secondary">
            Pilot sellers
          </Link>
          <Link href="/admin/go-live" className="rx-btn rx-btn--secondary">
            Go-live
          </Link>
          <Link href="/admin/pilot-review" className="rx-btn rx-btn--secondary">
            Daily review
          </Link>
          <Link href="/admin/incidents" className="rx-btn rx-btn--secondary">
            Incidents
          </Link>
          <Link href="/admin/hub-photos" className="rx-btn rx-btn--secondary">
            Hub photos
          </Link>
          <Link href="/admin/audit" className="rx-btn rx-btn--secondary">
            Audit log
          </Link>
          <Link href="/admin/news" className="rx-btn rx-btn--secondary">
            Newsroom
          </Link>
          <Link href="/admin/riders" className="rx-btn rx-btn--secondary">
            Rider applications
          </Link>
          <Link href="/admin/community-carriers" className="rx-btn rx-btn--secondary">
            Community carriers
          </Link>
          <Link href="/admin/walkers" className="rx-btn rx-btn--secondary">
            Walking couriers
          </Link>
          <Link href="/admin/jobs" className="rx-btn rx-btn--secondary">
            Background jobs
          </Link>
          <Link href="/admin/complaints" className="rx-btn rx-btn--secondary">
            Complaints
          </Link>
          <Link href="/hub?lang=en" className="rx-btn rx-btn--secondary">
            Hub desk
          </Link>
          <Link href="/counter?lang=en" className="rx-btn rx-btn--secondary">
            Counter
          </Link>
          <form action={signOut}>
            <button type="submit" className="rx-btn rx-btn--ghost">
              Sign out
            </button>
          </form>
        </nav>

        <PickupQueue rows={queue} riders={riders} />

        <StaffSection rows={rows} />
      </main>
      <SiteFooter />
    </>
  );
}
