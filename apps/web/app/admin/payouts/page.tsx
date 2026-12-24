import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PayoutDesk } from "../../../components/admin/PayoutDesk";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { parseQueue } from "../../../lib/seller/payouts";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Seller payouts", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Finance payout queue (T-140, FL-20): drafts are made every day at 06:00 Pakistan time. */
export default async function PayoutsAdminPage() {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/payouts");
  const { data, error } = await supabase.rpc("finance_payout_queue");
  if (error) notFound();
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Seller payouts</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Drafts are made every day at 06:00 (Pakistan
          time). One person approves, another pays with the slip.
        </p>
        <PayoutDesk queue={parseQueue(data)} />
      </main>
      <SiteFooter />
    </>
  );
}
