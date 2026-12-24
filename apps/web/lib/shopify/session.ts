/**
 * A usable Shopify token for the shop owner's own store (T-544): read it with shopify_token(),
 * refresh or migrate it when needed, and save the new pair with save_shopify_tokens().
 */
import type { supabaseServer } from "../supabase/server";
import type { ShopifyConfig } from "./config";
import { migrateToExpiring, refreshAccess, tokenAction } from "./tokens";

type Db = Pick<Awaited<ReturnType<typeof supabaseServer>>, "rpc">;

interface Stored {
  shop?: string;
  token?: string;
  refresh?: string | null;
  expires_at?: string | null;
}

export async function freshShopifyToken(
  db: Db,
  seller: string,
  cfg: ShopifyConfig | null,
  nowMs: number = Date.now(),
): Promise<{ shop: string; token: string } | null> {
  const { data } = await db.rpc("shopify_token", { p_seller: seller });
  const t = (data ?? null) as Stored | null;
  if (!t?.shop || !t.token) return null;
  const shop = t.shop;
  const action = tokenAction(t, nowMs);
  if (action === "use" || !cfg) return { shop, token: t.token };
  const next =
    action === "refresh" && t.refresh
      ? await refreshAccess(shop, cfg, t.refresh)
      : await migrateToExpiring(shop, cfg, t.token);
  if (!next) {
    // Migration failed: the old token still works. Refresh failed: use it only if not expired.
    const exp = t.expires_at ? Date.parse(t.expires_at) : Number.POSITIVE_INFINITY;
    return action === "migrate" || exp > nowMs ? { shop, token: t.token } : null;
  }
  await db.rpc("save_shopify_tokens", {
    p_seller: seller,
    p_old_token: t.token,
    p_token: next.token,
    p_refresh: next.refresh,
    p_expires_in: next.expiresIn,
    p_refresh_expires_in: next.refreshExpiresIn,
  });
  return { shop, token: next.token };
}
