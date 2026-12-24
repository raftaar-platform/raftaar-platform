/**
 * Shopify app connection (T-303 Shopify, ADR 0041). Pure helpers, Web Crypto only (works in the
 * Cloudflare Worker and in tests). Shopify's authorization code grant:
 *   1. seller enters their shop → we redirect to https://<shop>/admin/oauth/authorize
 *   2. Shopify sends them back with code, shop, state, hmac → we check hmac and state
 *   3. we exchange the code for an access token (server to server) and keep it for that seller.
 */
export const SHOPIFY_SCOPES = [
  "read_orders",
  "read_merchant_managed_fulfillment_orders",
  "write_merchant_managed_fulfillment_orders",
] as const;

export const SHOPIFY_API_VERSION = "2026-07";

/** Only real shop hosts: "my-shop" or "my-shop.myshopify.com" -> "my-shop.myshopify.com". */
export function shopDomain(input: string): string | null {
  const v = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  const host = v.endsWith(".myshopify.com") ? v : `${v}.myshopify.com`;
  return /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(host) ? host : null;
}

export function authorizeUrl(
  shop: string,
  clientId: string,
  redirectUri: string,
  state: string,
): string {
  const q = new URLSearchParams({
    client_id: clientId,
    scope: SHOPIFY_SCOPES.join(","),
    redirect_uri: redirectUri,
    state,
  });
  return `https://${shop}/admin/oauth/authorize?${q}`;
}

const enc = new TextEncoder();

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/** Constant-time comparison of two strings. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Redirect from Shopify: hex HMAC-SHA256 of the other parameters, sorted, joined with "&". */
export async function queryHmacOk(params: URLSearchParams, secret: string): Promise<boolean> {
  const given = params.get("hmac") ?? "";
  const rest = [...params.entries()]
    .filter(([k]) => k !== "hmac" && k !== "signature")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return /^[0-9a-f]{64}$/.test(given) && same(hex(await hmac(secret, rest)), given);
}

/** Webhook from Shopify: base64 HMAC-SHA256 of the raw body in X-Shopify-Hmac-Sha256. */
export async function webhookHmacOk(raw: string, header: string, secret: string): Promise<boolean> {
  return header.length > 0 && same(b64(await hmac(secret, raw)), header.trim());
}

/** A random state for the redirect (kept in an httpOnly cookie meanwhile). */
export function newState(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return hex(b);
}
