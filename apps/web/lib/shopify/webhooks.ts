/**
 * Shopify webhook topics we subscribe to (T-303, integrations/shopify/shopify.app.toml).
 * Pure so it can be tested; the route checks the signature first, then acts on this.
 *
 * - app/uninstalled, shop/redact: forget the shop (token and connection) — Shopify's terms
 *   ask for Merchant Data to be deleted within 30 days of uninstall.
 * - customers/data_request, customers/redact: acknowledged. We store no Shopify customer
 *   profile; a booked order becomes a parcel, a delivery record kept for legal and COD money
 *   records (Shopify allows keeping data the law requires). Support answers data requests
 *   from the parcel records (docs/integrations/shopify-app-store.md).
 */
export type ShopifyWebhookAction = "forget_shop" | "acknowledge";

export const SHOPIFY_WEBHOOK_TOPICS = [
  "app/uninstalled",
  "customers/data_request",
  "customers/redact",
  "shop/redact",
] as const;

export function webhookAction(topic: string): ShopifyWebhookAction {
  return topic === "app/uninstalled" || topic === "shop/redact" ? "forget_shop" : "acknowledge";
}
