import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { REFERRAL } from "@raftaar/domain";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { SITE_URL } from "../../../lib/public/site-map";
import { rs } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { applyCode } from "./actions";

export const metadata: Metadata = { title: "Invite a seller", robots: { index: false } };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  PENDING: "Getting started",
  HELD: "50 parcels delivered — reward on hold for 14 days",
  RELEASED: "Reward paid",
  BLOCKED: "Not eligible",
  EXPIRED: "60 days passed",
};

/** Seller: invite another shop and earn (T-074, ADR 0038). */
export default async function SellerRefer({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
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
  if (!seller) redirect("/seller/onboarding");

  const [{ data: code }, { data: refs }, { data: credits }] = await Promise.all([
    supabase.rpc("my_referral_code", { p_seller: seller }),
    supabase
      .from("seller_referrals")
      .select("referred_seller_id, referrer_seller_id, status, created_at")
      .order("created_at", { ascending: false }),
    supabase.from("referral_credits").select("kind, amount_minor").eq("seller_id", seller),
  ]);
  const mine = String(code ?? "");
  const list = (refs ?? []) as {
    referred_seller_id: string;
    referrer_seller_id: string;
    status: string;
    created_at: string;
  }[];
  const invited = list.filter((r) => r.referrer_seller_id === seller);
  const usedCode = list.some((r) => r.referred_seller_id === seller);
  const earned = ((credits ?? []) as { amount_minor: number }[]).reduce(
    (s, c) => s + c.amount_minor,
    0,
  );
  const link = `${SITE_URL}/join?ref=${mine}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(
    `Ship with Raftaar Express and get Rs 20 back on your first 10 parcels. Use my code ${mine}: ${link}`,
  )}`;
  const msg = typeof sp.msg === "string" ? sp.msg : null;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 720 }}>
        <h1 className="rx-h2">Invite a seller · سیلر کو دعوت دیں</h1>
        <p className="rx-muted">
          When a shop you invite has {REFERRAL.milestoneParcels} parcels delivered within{" "}
          {REFERRAL.windowDays} days, you get {rs(REFERRAL.referrerRewardMinor)} in your COD payout
          (after a {REFERRAL.holdDays}-day check). They get {rs(REFERRAL.newcomerPerParcelMinor)}{" "}
          back on each of their first {REFERRAL.newcomerParcels} delivered parcels.{" "}
          <Link href="/seller">Back to dashboard</Link>
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}

        <section className="rx-card rx-crates__box" style={{ display: "grid", gap: 12 }}>
          <span className="rx-muted">Your code</span>
          <strong className="rx-ltr" style={{ fontSize: 32, letterSpacing: "0.08em" }}>
            {mine}
          </strong>
          <a className="rx-btn rx-btn--primary" href={wa} target="_blank" rel="noreferrer">
            Share on WhatsApp
          </a>
          <span className="rx-muted rx-ltr" style={{ overflowWrap: "anywhere" }}>
            {link}
          </span>
        </section>

        <h2 className="rx-h3">Earned from referrals</h2>
        <p className="rx-ltr" style={{ fontSize: 24, fontWeight: 700 }}>
          {rs(earned)}
        </p>

        <h2 className="rx-h3">Shops you invited ({invited.length})</h2>
        {invited.length === 0 ? <p>None yet. Share your code with a shop you know.</p> : null}
        <ul>
          {invited.map((r) => (
            <li key={r.referred_seller_id}>
              {new Date(r.created_at).toLocaleDateString("en-PK")} · {STATUS[r.status] ?? r.status}
            </li>
          ))}
        </ul>

        {!usedCode ? (
          <form action={applyCode} className="rx-card rx-crates__box" style={{ marginTop: 16 }}>
            <input type="hidden" name="seller" value={seller} />
            <label className="rx-field">
              <span className="rx-field__label">Were you invited? Enter the code</span>
              <input
                className="rx-input rx-ltr"
                name="code"
                required
                maxLength={10}
                placeholder="RX-…"
              />
            </label>
            <button className="rx-btn rx-btn--secondary" type="submit">
              Use code
            </button>
          </form>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
