import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHOPIFY_API_VERSION, SHOPIFY_SCOPES } from "./oauth";
import { SHOPIFY_WEBHOOK_TOPICS, webhookAction } from "./webhooks";

const toml = readFileSync(
  new URL("../../../../integrations/shopify/shopify.app.toml", import.meta.url),
  "utf8",
);

describe("Shopify webhooks", () => {
  it("forgets the shop on uninstall and shop redaction", () => {
    expect(webhookAction("app/uninstalled")).toBe("forget_shop");
    expect(webhookAction("shop/redact")).toBe("forget_shop");
  });
  it("acknowledges customer privacy requests and unknown topics", () => {
    expect(webhookAction("customers/data_request")).toBe("acknowledge");
    expect(webhookAction("customers/redact")).toBe("acknowledge");
    expect(webhookAction("orders/create")).toBe("acknowledge");
  });
  it("app config subscribes every topic the route handles, with our scopes and version", () => {
    for (const t of SHOPIFY_WEBHOOK_TOPICS) expect(toml).toContain(`"${t}"`);
    expect(toml).toContain(`scopes = "${SHOPIFY_SCOPES.join(",")}"`);
    expect(toml).toContain(`api_version = "${SHOPIFY_API_VERSION}"`);
    expect(toml).toContain('uri = "https://raftaarexpress.pk/api/shopify/webhooks"');
    expect(toml).not.toMatch(/client_id = "[0-9a-f]{20,}"/);
  });
});
