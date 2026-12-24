/**
 * Shopify offline access tokens (T-544, ADR 0041). Shopify requires expiring offline tokens:
 * the access token lasts 1 hour and comes with a refresh token (90 days) that rotates on every
 * refresh. All calls are server to server, form-encoded, to https://<shop>/admin/oauth/access_token.
 *   - exchangeCode: the authorization code grant with expiring=1 (new connections)
 *   - refreshAccess: grant_type=refresh_token (before the access token runs out)
 *   - migrateToExpiring: token exchange of an old non-expiring token (connections made before
 *     T-544); Shopify retires the old token once it answers.
 */
import type { ShopifyConfig } from "./config";

export interface TokenSet {
  readonly token: string;
  readonly scopes: string;
  readonly refresh: string | null;
  readonly expiresIn: number | null;
  readonly refreshExpiresIn: number | null;
}

const OFFLINE = "urn:shopify:params:oauth:token-type:offline-access-token";

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

/** Shopify's token answer → TokenSet, or null when it is not a usable token. */
export function parseTokenResponse(j: unknown): TokenSet | null {
  const o = (j ?? {}) as Record<string, unknown>;
  const token = typeof o.access_token === "string" ? o.access_token : "";
  if (token.length < 20 || token.length > 200) return null;
  const refresh = typeof o.refresh_token === "string" ? o.refresh_token : "";
  return {
    token,
    scopes: typeof o.scope === "string" ? o.scope : "",
    refresh: refresh.length >= 20 && refresh.length <= 300 ? refresh : null,
    expiresIn: num(o.expires_in),
    refreshExpiresIn: num(o.refresh_token_expires_in),
  };
}

async function post(shop: string, body: Record<string, string>): Promise<TokenSet | null> {
  try {
    const r = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(body).toString(),
    });
    if (!r.ok) return null;
    return parseTokenResponse(await r.json());
  } catch {
    return null;
  }
}

const creds = (cfg: ShopifyConfig) => ({
  client_id: cfg.clientId,
  client_secret: cfg.clientSecret,
});

export function exchangeCode(shop: string, cfg: ShopifyConfig, code: string) {
  return post(shop, { ...creds(cfg), code, expiring: "1" });
}

export function refreshAccess(shop: string, cfg: ShopifyConfig, refresh: string) {
  return post(shop, { ...creds(cfg), grant_type: "refresh_token", refresh_token: refresh });
}

export function migrateToExpiring(shop: string, cfg: ShopifyConfig, token: string) {
  return post(shop, {
    ...creds(cfg),
    grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
    subject_token: token,
    subject_token_type: OFFLINE,
    requested_token_type: OFFLINE,
    expiring: "1",
  });
}

export interface StoredToken {
  readonly refresh?: string | null;
  readonly expires_at?: string | null;
}

/** Refresh 5 minutes early; an old token without a refresh token is migrated once. */
export const REFRESH_EARLY_MS = 5 * 60_000;

export function tokenAction(t: StoredToken, nowMs: number): "use" | "refresh" | "migrate" {
  if (!t.refresh) return t.expires_at ? "use" : "migrate";
  const exp = t.expires_at ? Date.parse(t.expires_at) : 0;
  return Number.isFinite(exp) && exp - nowMs > REFRESH_EARLY_MS ? "use" : "refresh";
}
