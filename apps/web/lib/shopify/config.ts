/**
 * Shopify app settings (T-303). Both come from Cloudflare Worker secrets set at deploy from
 * GitHub secrets SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET — never from the repository.
 * Until they exist, the Shopify page says the connection is being set up.
 */
import { SITE_URL } from "../public/site-map";

export interface ShopifyConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
}

export function shopifyConfig(): ShopifyConfig | null {
  const clientId = process.env.SHOPIFY_CLIENT_ID ?? "";
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET ?? "";
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: `${SITE_URL}/api/shopify/callback` };
}

export const STATE_COOKIE = "rx_shopify_state";

/** T-544: shop waiting to be connected after the merchant signs in (signed, 30 minutes). */
export const PENDING_COOKIE = "rx_shopify_pending";
export const PENDING_SECONDS = 1800;
