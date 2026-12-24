import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { pkTime } from "../../../lib/shared/format";
import { shopifyConfig } from "../../../lib/shopify/config";
import { supabaseServer } from "../../../lib/supabase/server";
import { disconnectShopify } from "./actions";

export const metadata: Metadata = { title: "Shopify", robots: { index: false } };
export const dynamic = "force-dynamic";

const RESULT: Record<string, { tone: "success" | "danger" | "info"; text: string }> = {
  ok: { tone: "success", text: "Your Shopify store is connected." },
  shop: { tone: "danger", text: "Enter your store name, e.g. myshop or myshop.myshopify.com." },
  owner: { tone: "danger", text: "Only the shop owner can connect a store." },
  expired: {
    tone: "danger",
    text: "The connection took too long or was started elsewhere. Please try again.",
  },
  signature: { tone: "danger", text: "Shopify's answer could not be checked. Please try again." },
  token: { tone: "danger", text: "Shopify did not give access. Please try again." },
  elsewhere: {
    tone: "danger",
    text: "This store is already connected to another Raftaar account.",
  },
  save: { tone: "danger", text: "Could not save the connection. Please try again." },
  not_ready: { tone: "info", text: "Shopify connection is being set up. Please check back soon." },
};

/** Seller: connect a Shopify store (T-303 Shopify, slice 1). */
export default async function SellerShopifyPage({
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
  const own = (roles ?? []).find((r) => r.role === "seller_owner")?.seller_id as string | undefined;
  const any = (roles ?? []).find((r) => r.role === "seller_owner" || r.role === "seller_staff")
    ?.seller_id as string | undefined;
  if (!any) redirect("/seller/onboarding");
  const { data: conn } = await supabase
    .from("shopify_connections")
    .select("shop, connected_at")
    .eq("seller_id", any)
    .maybeSingle();
  const c = conn as { shop: string; connected_at: string } | null;
  const ready = shopifyConfig() !== null;
  const r = typeof sp.r === "string" ? RESULT[sp.r] : undefined;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 720 }}>
        <p>
          <Link href="/seller/api">← API and integrations</Link>
        </p>
        <h1 className="rx-h2">Shopify · شاپیفائی</h1>
        <p className="rx-muted">
          Connect your Shopify store to book Raftaar deliveries from your orders and send the
          tracking link back to your customer automatically.
        </p>
        {r ? <Banner tone={r.tone}>{r.text}</Banner> : null}
        {c ? (
          <section className="rx-card" style={{ display: "grid", gap: 12 }}>
            <p style={{ margin: 0 }}>
              Connected: <strong className="rx-ltr">{c.shop}</strong> · since{" "}
              {pkTime(c.connected_at)}
            </p>
            <p className="rx-field__hint" style={{ margin: 0 }}>
              Booking orders from this page arrives next; until then you can book with the API.
            </p>
            {own ? (
              <form action={disconnectShopify}>
                <input type="hidden" name="seller" value={own} />
                <button className="rx-btn" type="submit">
                  Disconnect
                </button>
              </form>
            ) : null}
          </section>
        ) : !ready ? (
          <Banner tone="info">{RESULT.not_ready?.text}</Banner>
        ) : own ? (
          <form
            action="/api/shopify/install"
            method="get"
            className="rx-card rx-crates__box"
            style={{ display: "grid", gap: 12 }}
          >
            <label className="rx-field">
              <span className="rx-field__label">Your store name</span>
              <input
                className="rx-input rx-ltr"
                name="shop"
                required
                maxLength={80}
                placeholder="myshop.myshopify.com"
              />
            </label>
            <button className="rx-btn rx-btn--primary" type="submit">
              Connect Shopify
            </button>
          </form>
        ) : (
          <p>Only the shop owner can connect a store.</p>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
