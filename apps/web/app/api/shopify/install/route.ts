import { NextResponse } from "next/server";
import {
  PENDING_COOKIE,
  PENDING_SECONDS,
  shopifyConfig,
  STATE_COOKIE,
} from "../../../../lib/shopify/config";
import {
  authorizeUrl,
  installRequestOk,
  newState,
  shopDomain,
  signPending,
} from "../../../../lib/shopify/oauth";
import { supabaseServer } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Step 1 of connecting a Shopify store (T-303, T-544).
 *   - From Shopify: the merchant clicked install in Shopify admin or the App Store, so the link
 *     is signed (shop, timestamp, hmac). No shop name is typed. If they are not signed in to
 *     Raftaar yet, we remember the shop in a signed cookie and send them to sign in; the Shopify
 *     page then offers "Finish connecting".
 *   - Fallback: a signed-in owner typed their store name on /seller/shopify.
 */
export async function GET(req: Request): Promise<NextResponse> {
  const url = new URL(req.url);
  const p = url.searchParams;
  const back = (r: string) => NextResponse.redirect(new URL(`/seller/shopify?r=${r}`, url));
  const cfg = shopifyConfig();
  if (!cfg) return back("not_ready");
  const fromShopify = p.has("hmac");
  const nowSec = Math.floor(Date.now() / 1000);
  if (fromShopify && !(await installRequestOk(p, cfg.clientSecret, nowSec))) {
    return back("signature");
  }
  const shop = shopDomain(p.get("shop") ?? "");
  if (!shop) return back("shop");

  const remember = async (res: NextResponse) => {
    if (fromShopify) {
      res.cookies.set(
        PENDING_COOKIE,
        await signPending(shop, nowSec + PENDING_SECONDS, cfg.clientSecret),
        { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: PENDING_SECONDS },
      );
    }
    return res;
  };

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return remember(NextResponse.redirect(new URL("/login?next=/seller/shopify", url)));
  }
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const list = (roles ?? []) as { role: string; seller_id: string | null }[];
  const seller = list.find((r) => r.role === "seller_owner")?.seller_id ?? undefined;
  if (!seller) {
    // New merchant: set up the seller account first; the pending shop waits for them.
    const isSellerStaff = list.some((r) => r.role === "seller_staff");
    return remember(
      isSellerStaff ? back("owner") : NextResponse.redirect(new URL("/seller/onboarding", url)),
    );
  }
  if (fromShopify) {
    // Opening the app from Shopify admin when this store is already connected: just show it.
    const { data: conn } = await supabase
      .from("shopify_connections")
      .select("shop")
      .eq("seller_id", seller)
      .maybeSingle();
    if ((conn as { shop?: string } | null)?.shop === shop) {
      const res = NextResponse.redirect(new URL("/seller/shopify", url));
      res.cookies.delete({ name: PENDING_COOKIE, path: "/" });
      return res;
    }
  }
  const state = newState();
  const res = NextResponse.redirect(authorizeUrl(shop, cfg.clientId, cfg.redirectUri, state));
  res.cookies.set(STATE_COOKIE, `${state}.${seller}.${shop}`, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/shopify",
    maxAge: 600,
  });
  res.cookies.delete({ name: PENDING_COOKIE, path: "/" });
  return res;
}
