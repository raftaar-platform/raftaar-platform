import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { pkTime } from "../../../lib/shared/format";
import { cookies } from "next/headers";
import { PENDING_COOKIE, shopifyConfig } from "../../../lib/shopify/config";
import { readPending } from "../../../lib/shopify/oauth";
import { freshShopifyToken } from "../../../lib/shopify/session";
import { supabaseServer } from "../../../lib/supabase/server";
import { bookingKey, openOrders, type ShopifyOrder } from "../../../lib/shopify/orders";
import { rs } from "../../../lib/shared/format";
import { bookShopifyOrder, disconnectShopify } from "./actions";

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

const BOOK_ERR: Record<string, string> = {
  name: "the customer's name is missing in Shopify",
  phone: "the phone number is not a valid Pakistani mobile",
  address: "the address is too short",
  city: "we do not deliver to this city yet",
  weight: "the weight is outside 1 g – 30 kg",
  cod_limit: "the COD amount is above your limit",
  not_approved: "your seller account is not approved yet",
};

/** Messages after "Book with Raftaar" (booked:AWB, booked_no_tracking:AWB, book:<reason>, …). */
function bookResult(r: string): { tone: "success" | "danger" | "info"; text: string } | undefined {
  const [kind, rest = ""] = r.split(":");
  if (kind === "booked")
    return { tone: "success", text: `Booked ${rest}. Tracking sent to Shopify.` };
  if (kind === "booked_no_tracking")
    return {
      tone: "info",
      text: `Booked ${rest}. Shopify did not accept the tracking; add it there by hand.`,
    };
  if (kind === "book")
    return { tone: "danger", text: `Not booked: ${BOOK_ERR[rest] ?? "please try again"}.` };
  const other: Record<string, string> = {
    city: "Not booked: we could not match the city in this order to one of our cities.",
    order_gone: "That order is no longer open in Shopify.",
    shopify_down: "Shopify did not answer. Please try again.",
    not_connected: "Connect your store first.",
    book_failed: "Could not book. Please try again.",
  };
  return other[kind ?? ""] ? { tone: "danger", text: other[kind ?? ""] ?? "" } : undefined;
}

/** Seller: connect a Shopify store and book its orders (T-303 Shopify, slices 1–2). */
export default async function SellerShopifyPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  // T-544: Shopify opens the app URL with a signed install link (shop, timestamp, hmac). Hand it
  // to the install route before anything else, signed in or not.
  if (typeof sp.hmac === "string" && typeof sp.shop === "string") {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
    redirect(`/api/shopify/install?${q}`);
  }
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
  const cfg = shopifyConfig();
  const ready = cfg !== null;
  const pendingRaw = (await cookies()).get(PENDING_COOKIE)?.value ?? "";
  const pending =
    !conn && cfg && pendingRaw
      ? await readPending(pendingRaw, cfg.clientSecret, Math.floor(Date.now() / 1000))
      : null;
  const rawR = typeof sp.r === "string" ? sp.r : "";
  const r = RESULT[rawR] ?? bookResult(rawR);

  // T-303 slice 2: open orders from the connected store, and which ones are already booked.
  let orders: ShopifyOrder[] = [];
  let ordersError = false;
  const booked = new Map<string, string>();
  if (c && own) {
    const t = await freshShopifyToken(supabase, own, shopifyConfig());
    if (t) {
      try {
        orders = await openOrders(t.shop, t.token);
      } catch {
        ordersError = true;
      }
    }
    if (orders.length) {
      const { data: ps } = await supabase
        .from("parcels")
        .select("awb, booking_key")
        .eq("seller_id", own)
        .in(
          "booking_key",
          orders.map((o) => bookingKey(o.id)),
        );
      for (const p of (ps ?? []) as { awb: string; booking_key: string }[])
        booked.set(p.booking_key, p.awb);
    }
  }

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
              Open, unfulfilled orders are listed below. Book one and the tracking number goes back
              to Shopify, which tells your customer.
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
        ) : null}
        {c && own ? (
          <section style={{ marginTop: 16 }}>
            <h2 className="rx-h3">Orders to ship</h2>
            {ordersError ? (
              <Banner tone="warning">Could not load orders from Shopify. Try again shortly.</Banner>
            ) : null}
            {!ordersError && orders.length === 0 ? <p>No open orders waiting to ship.</p> : null}
            <div style={{ display: "grid", gap: 12 }}>
              {orders.map((o) => {
                const awb = booked.get(bookingKey(o.id));
                return (
                  <article key={o.id} className="rx-card" style={{ display: "grid", gap: 6 }}>
                    <strong>
                      {o.name} · {o.receiver.name || "—"}
                    </strong>
                    <span className="rx-field__hint">
                      {o.receiver.address || "No address"} · {o.receiver.city || "No city"} ·{" "}
                      {(o.grams / 1000).toFixed(1)} kg ·{" "}
                      {o.cod ? `COD ${rs(o.codMinor)}` : "Prepaid"}
                    </span>
                    {awb ? (
                      <a href={`/track?awb=${awb}`} className="rx-ltr">
                        Booked: {awb}
                      </a>
                    ) : (
                      <form action={bookShopifyOrder}>
                        <input type="hidden" name="seller" value={own} />
                        <input type="hidden" name="order" value={o.id} />
                        <button className="rx-btn rx-btn--primary" type="submit">
                          Book with Raftaar
                        </button>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}
        {c ? null : !ready ? (
          <Banner tone="info">{RESULT.not_ready?.text}</Banner>
        ) : own ? (
          <>
            {pending ? (
              <section className="rx-card" style={{ display: "grid", gap: 12, marginBottom: 16 }}>
                <p style={{ margin: 0 }}>
                  You started installing Raftaar Express from Shopify for{" "}
                  <strong className="rx-ltr">{pending}</strong>.
                </p>
                <a
                  className="rx-btn rx-btn--primary"
                  href={`/api/shopify/install?${new URLSearchParams({ shop: pending })}`}
                >
                  Finish connecting
                </a>
              </section>
            ) : null}
            <p className="rx-field__hint" style={{ margin: "0 0 8px" }}>
              Easiest: install Raftaar Express from your Shopify admin. Or connect by store name:
            </p>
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
          </>
        ) : (
          <p>Only the shop owner can connect a store.</p>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
