import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authorizeUrl, newState, queryHmacOk, shopDomain, webhookHmacOk } from "./oauth";

const SECRET = "test-secret-not-real";

describe("Shopify connection", () => {
  it("accepts only shop hosts", () => {
    expect(shopDomain("My-Shop")).toBe("my-shop.myshopify.com");
    expect(shopDomain("https://my-shop.myshopify.com/admin")).toBe("my-shop.myshopify.com");
    expect(shopDomain("evil.com")).toBeNull();
    expect(shopDomain("a.b.myshopify.com")).toBeNull();
    expect(shopDomain("")).toBeNull();
  });
  it("builds the authorize link with our scopes", () => {
    const u = new URL(authorizeUrl("my-shop.myshopify.com", "cid", "https://x.test/cb", "st"));
    expect(u.host).toBe("my-shop.myshopify.com");
    expect(u.searchParams.get("scope")).toContain("read_orders");
    expect(u.searchParams.get("state")).toBe("st");
  });
  it("checks the redirect signature", async () => {
    const msg = "code=abc&shop=my-shop.myshopify.com&state=st&timestamp=1";
    const h = createHmac("sha256", SECRET).update(msg).digest("hex");
    const p = new URLSearchParams(
      `shop=my-shop.myshopify.com&code=abc&timestamp=1&state=st&hmac=${h}`,
    );
    expect(await queryHmacOk(p, SECRET)).toBe(true);
    p.set("code", "changed");
    expect(await queryHmacOk(p, SECRET)).toBe(false);
  });
  it("checks webhook signatures", async () => {
    const body = '{"shop_domain":"my-shop.myshopify.com"}';
    const h = createHmac("sha256", SECRET).update(body).digest("base64");
    expect(await webhookHmacOk(body, h, SECRET)).toBe(true);
    expect(await webhookHmacOk(`${body} `, h, SECRET)).toBe(false);
    expect(await webhookHmacOk(body, "", SECRET)).toBe(false);
  });
  it("makes long random states", () => {
    expect(newState()).toMatch(/^[0-9a-f]{48}$/);
    expect(newState()).not.toBe(newState());
  });
});
