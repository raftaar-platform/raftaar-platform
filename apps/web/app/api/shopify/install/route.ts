import { NextResponse } from "next/server";
import { shopifyConfig, STATE_COOKIE } from "../../../../lib/shopify/config";
import { authorizeUrl, newState, shopDomain } from "../../../../lib/shopify/oauth";
import { supabaseServer } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

/** Step 1: a signed-in shop owner starts connecting their Shopify store (T-303). */
export async function GET(req: Request): Promise<NextResponse> {
  const url = new URL(req.url);
  const back = (r: string) => NextResponse.redirect(new URL(`/seller/shopify?r=${r}`, url));
  const cfg = shopifyConfig();
  if (!cfg) return back("not_ready");
  const shop = shopDomain(url.searchParams.get("shop") ?? "");
  if (!shop) return back("shop");
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url));
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .eq("role", "seller_owner")
    .is("revoked_at", null);
  const seller = roles?.[0]?.seller_id as string | undefined;
  if (!seller) return back("owner");
  const state = newState();
  const res = NextResponse.redirect(authorizeUrl(shop, cfg.clientId, cfg.redirectUri, state));
  res.cookies.set(STATE_COOKIE, `${state}.${seller}.${shop}`, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/shopify",
    maxAge: 600,
  });
  return res;
}
