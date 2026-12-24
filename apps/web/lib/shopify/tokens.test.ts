import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installRequestOk, readPending, signPending } from "./oauth";
import { freshShopifyToken } from "./session";
import {
  exchangeCode,
  migrateToExpiring,
  parseTokenResponse,
  refreshAccess,
  tokenAction,
} from "./tokens";

const SECRET = "test-secret-not-real";
const CFG = { clientId: "cid", clientSecret: SECRET, redirectUri: "https://x.test/cb" };
const SHOP = "my-shop.myshopify.com";
const NOW = Date.parse("2026-12-24T12:00:00Z");
const TOK = "shpat_fake_token_for_tests_000";
const NEW = {
  access_token: "shpat_fake_token_for_tests_111",
  scope: "read_orders",
  expires_in: 3600,
  refresh_token: "shprt_fake_refresh_for_tests_111",
  refresh_token_expires_in: 7776000,
};

function signed(q: Record<string, string>): URLSearchParams {
  const p = new URLSearchParams(q);
  const msg = [...p.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  p.set("hmac", createHmac("sha256", SECRET).update(msg).digest("hex"));
  return p;
}

function mockFetch(status: number, body: unknown) {
  const f = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", f);
  return f;
}

afterEach(() => vi.unstubAllGlobals());

describe("Shopify install link (T-544)", () => {
  const nowSec = 1_800_000_000;
  it("accepts a fresh signed link from Shopify", async () => {
    expect(
      await installRequestOk(
        signed({ shop: SHOP, timestamp: String(nowSec - 60), host: "abc" }),
        SECRET,
        nowSec,
      ),
    ).toBe(true);
  });
  it("refuses a wrong signature, an old link or a bad shop", async () => {
    const p = signed({ shop: SHOP, timestamp: String(nowSec) });
    p.set("shop", "other-shop.myshopify.com");
    expect(await installRequestOk(p, SECRET, nowSec)).toBe(false);
    expect(
      await installRequestOk(
        signed({ shop: SHOP, timestamp: String(nowSec - 90_000) }),
        SECRET,
        nowSec,
      ),
    ).toBe(false);
    expect(
      await installRequestOk(
        signed({ shop: "evil.com", timestamp: String(nowSec) }),
        SECRET,
        nowSec,
      ),
    ).toBe(false);
    expect(await installRequestOk(signed({ shop: SHOP }), SECRET, nowSec)).toBe(false);
  });
  it("keeps a pending shop only while signed and unexpired", async () => {
    const v = await signPending(SHOP, nowSec + 1800, SECRET);
    expect(await readPending(v, SECRET, nowSec)).toBe(SHOP);
    expect(await readPending(v, SECRET, nowSec + 1801)).toBeNull();
    expect(await readPending(v, "another-secret", nowSec)).toBeNull();
    expect(await readPending(v.replace("my-shop", "my-shoq"), SECRET, nowSec)).toBeNull();
    expect(await readPending("junk", SECRET, nowSec)).toBeNull();
  });
});

describe("Shopify expiring tokens (T-544)", () => {
  it("parses Shopify's answer", () => {
    expect(parseTokenResponse(NEW)).toEqual({
      token: NEW.access_token,
      scopes: "read_orders",
      refresh: NEW.refresh_token,
      expiresIn: 3600,
      refreshExpiresIn: 7776000,
    });
    expect(parseTokenResponse({ access_token: TOK })?.refresh).toBeNull();
    expect(parseTokenResponse({ error: "invalid_grant" })).toBeNull();
  });
  it("decides when to refresh or migrate", () => {
    expect(tokenAction({ refresh: "r", expires_at: "2026-12-24T12:30:00Z" }, NOW)).toBe("use");
    expect(tokenAction({ refresh: "r", expires_at: "2026-12-24T12:04:00Z" }, NOW)).toBe("refresh");
    expect(tokenAction({ refresh: "r", expires_at: null }, NOW)).toBe("refresh");
    expect(tokenAction({ refresh: null, expires_at: null }, NOW)).toBe("migrate");
  });
  it("asks for expiring tokens and sends the right grants", async () => {
    const f = mockFetch(200, NEW);
    await exchangeCode(SHOP, CFG, "code123");
    await refreshAccess(SHOP, CFG, "shprt_old");
    await migrateToExpiring(SHOP, CFG, TOK);
    const bodies = f.mock.calls.map((c) => new URLSearchParams(String(c[1]?.body)));
    expect(f.mock.calls[0]?.[0]).toBe(`https://${SHOP}/admin/oauth/access_token`);
    expect(bodies[0]?.get("expiring")).toBe("1");
    expect(bodies[0]?.get("code")).toBe("code123");
    expect(bodies[1]?.get("grant_type")).toBe("refresh_token");
    expect(bodies[1]?.get("refresh_token")).toBe("shprt_old");
    expect(bodies[2]?.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:token-exchange");
    expect(bodies[2]?.get("subject_token")).toBe(TOK);
    expect(bodies[2]?.get("requested_token_type")).toBe(
      "urn:shopify:params:oauth:token-type:offline-access-token",
    );
    expect(bodies[2]?.get("expiring")).toBe("1");
  });
  it("returns null when Shopify refuses", async () => {
    mockFetch(401, { error: "invalid_grant" });
    expect(await refreshAccess(SHOP, CFG, "shprt_dead")).toBeNull();
  });
});

describe("freshShopifyToken", () => {
  const db = (stored: unknown) => {
    const rpc = vi.fn(async (fn: string) => ({
      data: fn === "shopify_token" ? stored : "ok",
      error: null,
    }));
    return { rpc } as unknown as Parameters<typeof freshShopifyToken>[0] & { rpc: typeof rpc };
  };
  it("uses a token that is still fresh", async () => {
    const f = mockFetch(200, NEW);
    const d = db({
      shop: SHOP,
      token: TOK,
      refresh: "shprt_x_000000000000000",
      expires_at: "2026-12-24T12:40:00Z",
    });
    expect(await freshShopifyToken(d, "s1", CFG, NOW)).toEqual({ shop: SHOP, token: TOK });
    expect(f).not.toHaveBeenCalled();
  });
  it("refreshes a token about to run out and saves the new pair", async () => {
    mockFetch(200, NEW);
    const d = db({
      shop: SHOP,
      token: TOK,
      refresh: "shprt_x_000000000000000",
      expires_at: "2026-12-24T12:02:00Z",
    });
    expect(await freshShopifyToken(d, "s1", CFG, NOW)).toEqual({
      shop: SHOP,
      token: NEW.access_token,
    });
    expect(d.rpc).toHaveBeenCalledWith(
      "save_shopify_tokens",
      expect.objectContaining({
        p_old_token: TOK,
        p_token: NEW.access_token,
        p_refresh: NEW.refresh_token,
        p_expires_in: 3600,
      }),
    );
  });
  it("migrates an old non-expiring token once", async () => {
    const f = mockFetch(200, NEW);
    const d = db({ shop: SHOP, token: TOK, refresh: null, expires_at: null });
    expect((await freshShopifyToken(d, "s1", CFG, NOW))?.token).toBe(NEW.access_token);
    expect(new URLSearchParams(String(f.mock.calls[0]?.[1]?.body)).get("subject_token")).toBe(TOK);
  });
  it("keeps the old token if migration fails; gives up on an expired token if refresh fails", async () => {
    mockFetch(500, {});
    expect((await freshShopifyToken(db({ shop: SHOP, token: TOK }), "s1", CFG, NOW))?.token).toBe(
      TOK,
    );
    expect(
      await freshShopifyToken(
        db({
          shop: SHOP,
          token: TOK,
          refresh: "shprt_x_000000000000000",
          expires_at: "2026-12-24T11:00:00Z",
        }),
        "s1",
        CFG,
        NOW,
      ),
    ).toBeNull();
  });
  it("returns null when the store is not connected", async () => {
    expect(await freshShopifyToken(db(null), "s1", CFG, NOW)).toBeNull();
  });
});
