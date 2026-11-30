import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { supabaseServer } from "../../lib/supabase/server";
import { signOut } from "../login/actions";

export const metadata: Metadata = { title: "Seller dashboard", robots: { index: false } };

/** Protected placeholder (T-050). The full seller dashboard (approved design) comes next. */
export default async function SellerPage() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, status, preferred_locale")
    .eq("id", user.id)
    .maybeSingle();
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const isSeller = (roles ?? []).some(
    (r) => r.role === "seller_owner" || r.role === "seller_staff",
  );

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ maxWidth: 760, display: "grid", gap: 20 }}>
        <h1 className="rx-h2">Assalam o Alaikum, {profile?.full_name ?? user.email}</h1>
        {isSeller ? (
          <Banner tone="success">
            Your seller dashboard is being built. Booking and parcels appear here soon.
          </Banner>
        ) : (
          <Banner tone="info">
            You&apos;re signed in. Your seller account is waiting for approval; our team will
            contact you.
          </Banner>
        )}
        <p className="rx-lead">Signed in as {user.email}</p>
        <form action={signOut}>
          <button type="submit" className="rx-btn rx-btn--secondary">
            Sign out
          </button>
        </form>
      </main>
      <SiteFooter />
    </>
  );
}
