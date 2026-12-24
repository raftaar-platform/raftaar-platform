import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { SellerDashboard } from "../../components/seller/SellerDashboard";
import { EMPTY_DASHBOARD } from "../../lib/seller/seller-dashboard";
import { loadSellerDashboard } from "../../lib/seller/seller-data";
import { SELLER_TEXT } from "../../lib/seller/seller-text";
import { supabaseServer } from "../../lib/supabase/server";
import { signOut } from "../login/actions";

export const metadata: Metadata = { title: "Seller dashboard", robots: { index: false } };

interface Props {
  readonly searchParams: Promise<{ readonly lang?: string | string[] }>;
}

export default async function SellerPage({ searchParams }: Props) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { lang: q } = await searchParams;
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, preferred_locale")
    .eq("id", user.id)
    .maybeSingle();
  const lang: "en" | "ur" =
    q === "en" || q === "ur" ? q : profile?.preferred_locale === "en" ? "en" : "ur";

  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const sellerId = (roles ?? []).find((r) => r.role === "seller_owner" || r.role === "seller_staff")
    ?.seller_id as string | undefined;

  // T-052: until an admin approves the KYC, the seller finishes sign-up instead.
  if (!sellerId) redirect(`/seller/onboarding?lang=${lang}`);
  const { data: kyc } = await supabase
    .from("sellers")
    .select("kyc_status")
    .eq("id", sellerId)
    .maybeSingle();
  if (kyc?.kyc_status !== "approved") redirect(`/seller/onboarding?lang=${lang}`);

  const data = sellerId
    ? await loadSellerDashboard(supabase, sellerId)
    : { ...EMPTY_DASHBOARD, shopName: profile?.full_name ?? user.email ?? "" };

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <SellerDashboard
          data={data}
          lang={lang}
          isSeller={Boolean(sellerId)}
          langHref={`/seller?lang=${lang === "ur" ? "en" : "ur"}`}
          footer={
            <form action={signOut}>
              <button type="submit" className="rx-btn rx-btn--secondary">
                {SELLER_TEXT[lang].signOut}
              </button>
            </form>
          }
        />
      </main>
      <SiteFooter />
    </>
  );
}
