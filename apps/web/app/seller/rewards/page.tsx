import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ActivityCard, parseActivity } from "../../../components/rewards/ActivityCard";
import { RewardsCard, parseRewards } from "../../../components/rewards/RewardsCard";
import { Banner } from "../../../components/ui/Feedback";
import { supabaseServer } from "../../../lib/supabase/server";

export const metadata: Metadata = { title: "Rewards", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Seller: activity points, level, badges, streak and challenges (T-075). */
export default async function SellerRewards({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ur";
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const seller = (roles ?? []).find((r) => r.role === "seller_owner" || r.role === "seller_staff")
    ?.seller_id as string | undefined;
  if (!seller) redirect(`/seller/onboarding?lang=${lang}`);
  const [{ data, error }, { data: activity }] = await Promise.all([
    supabase.rpc("my_reward_points", { p_seller: seller }),
    supabase.rpc("my_reward_activity", { p_seller: seller }),
  ]);
  const ur = lang === "ur";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 720 }}>
        <p>
          <Link href={`/seller?lang=${lang}`}>{ur ? "ڈیش بورڈ پر واپس" : "← Dashboard"}</Link> ·{" "}
          <Link href={`/seller/rewards?lang=${ur ? "en" : "ur"}`}>{ur ? "English" : "اردو"}</Link>
        </p>
        <h1 className="rx-h2" lang={lang} dir={ur ? "rtl" : "ltr"}>
          {ur ? "انعامات" : "Rewards"}
        </h1>
        {error ? (
          <Banner tone="warning">
            {ur
              ? "پوائنٹس ابھی نہیں کھل سکے۔ دوبارہ کوشش کریں۔"
              : "Could not load points. Try again."}
          </Banner>
        ) : null}
        <RewardsCard data={parseRewards(data)} lang={lang} seller />
        <ActivityCard data={parseActivity(activity)} lang={lang} seller />
      </main>
      <SiteFooter />
    </>
  );
}
