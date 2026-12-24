import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { shopifyConfig, STATE_COOKIE } from "../../../../lib/shopify/config";
import { queryHmacOk, shopDomain } from "../../../../lib/shopify/oauth";
import { supabaseServer } from "../../../../lib/supabase/server";
import { exchangeCode } from "../../../../lib/shopify/tokens";

export const dynamic = "force-dynamic";

/** Step 2: Shopify sends the owner back; check everything, get the token, keep it (T-303, T-544). */
export async function GET(req: Request): Promise<NextResponse> {
  const url = new URL(req.url);
  const back = (r: string) => {
    const res = NextResponse.redirect(new URL(`/seller/shopify?r=${r}`, url));
    res.cookies.delete({ name: STATE_COOKIE, path: "/api/shopify" });
    return res;
  };
  const cfg = shopifyConfig();
  if (!cfg) return back("not_ready");
  const p = url.searchParams;
  const shop = shopDomain(p.get("shop") ?? "");
  const saved = (await cookies()).get(STATE_COOKIE)?.value ?? "";
  const m = /^([0-9a-f]{48})\.([0-9a-f-]{36})\.([a-z0-9.-]+)$/.exec(saved);
  const state = m?.[1];
  const seller = m?.[2];
  const cookieShop = m?.[3];
  if (!shop || !state || shop !== cookieShop || p.get("state") !== state) return back("expired");
  if (!(await queryHmacOk(p, cfg.clientSecret))) return back("signature");
  const code = p.get("code") ?? "";
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(code)) return back("signature");
  // T-544: ask for an expiring offline token (1 hour) with a refresh token.
  const got = await exchangeCode(shop, cfg, code);
  if (!got) return back("token");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_shopify_connection", {
    p_seller: seller,
    p_shop: shop,
    p_token: got.token,
    p_scopes: got.scopes,
    p_refresh: got.refresh,
    p_expires_in: got.expiresIn,
    p_refresh_expires_in: got.refreshExpiresIn,
  });
  if (error) return back(error.message.startsWith("SHOP_LINKED_ELSEWHERE") ? "elsewhere" : "save");
  return back("ok");
}
