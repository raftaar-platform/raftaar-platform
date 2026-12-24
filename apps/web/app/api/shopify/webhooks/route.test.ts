import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn(async () => ({ data: null, error: null }));
vi.mock("../../../../lib/supabase/server", () => ({
  supabaseServer: async () => ({ rpc }),
}));

const SECRET = "test-secret-not-real";
const body = '{"shop_id":1,"shop_domain":"my-shop.myshopify.com"}';
const sign = (b: string) => createHmac("sha256", SECRET).update(b).digest("base64");
const call = async (topic: string, hmac: string) => {
  const { POST } = await import("./route");
  return POST(
    new Request("https://x.test/api/shopify/webhooks", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-shopify-topic": topic,
        "x-shopify-shop-domain": "my-shop.myshopify.com",
        "x-shopify-hmac-sha256": hmac,
      },
    }),
  );
};

describe("Shopify webhook route", () => {
  beforeEach(() => {
    vi.stubEnv("SHOPIFY_CLIENT_ID", "test-client");
    vi.stubEnv("SHOPIFY_CLIENT_SECRET", SECRET);
    rpc.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses a bad signature with 401 for every topic", async () => {
    for (const t of [
      "customers/data_request",
      "customers/redact",
      "shop/redact",
      "app/uninstalled",
    ]) {
      expect((await call(t, "bad")).status).toBe(401);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("acknowledges customer requests with 200 and touches nothing", async () => {
    expect((await call("customers/data_request", sign(body))).status).toBe(200);
    expect((await call("customers/redact", sign(body))).status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("forgets the shop on shop/redact and app/uninstalled", async () => {
    expect((await call("shop/redact", sign(body))).status).toBe(200);
    expect((await call("app/uninstalled", sign(body))).status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith(
      "shopify_shop_redact",
      expect.objectContaining({ p_shop: "my-shop.myshopify.com", p_hmac: expect.any(String) }),
    );
  });
});
