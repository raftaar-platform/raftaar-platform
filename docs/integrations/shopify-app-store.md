# Shopify app: config file and App Store readiness (T-303)

Today sellers connect their store from `/seller/shopify` through our Dev Dashboard app
(ADR 0041). That works without an App Store listing. This page covers the app config file
and what is left before we can list publicly.

## 1. App config file (`integrations/shopify/shopify.app.toml`)

The compliance webhooks are set **only** through this file and Shopify CLI; the Dev Dashboard
has no screen for them. The file sets:

- App URL `https://raftaarexpress.pk/seller/shopify`, redirect
  `https://raftaarexpress.pk/api/shopify/callback`, not embedded, legacy install flow.
- Scopes `read_orders`, `read_merchant_managed_fulfillment_orders`,
  `write_merchant_managed_fulfillment_orders` (a test keeps them equal to the code).
- Webhooks, API version `2026-07`, all to `https://raftaarexpress.pk/api/shopify/webhooks`:
  `app/uninstalled`, and the mandatory `customers/data_request`, `customers/redact`,
  `shop/redact`.

The route checks Shopify's signature first: wrong signature → **401**, signed → **200** at once
(tests in `app/api/shopify/webhooks/route.test.ts`).

| Topic                                | What we do                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app/uninstalled`                    | Delete the shop's token and connection now.                                                                                                      |
| `shop/redact` (48 h after uninstall) | Same; nothing of the shop stays.                                                                                                                 |
| `customers/redact`                   | Acknowledge. We keep no Shopify customer profile. Booked orders are parcels: delivery and COD records we must keep by law (Shopify allows this). |
| `customers/data_request`             | Acknowledge. Support sends the customer's parcel records to the merchant within 30 days on request.                                              |

### Founder steps (about 10 minutes, on a computer)

1. Install Node.js 20+ and Shopify CLI: `npm install -g @shopify/cli@latest`.
2. Get the repo: `git clone https://github.com/raftaar-platform/raftaar-platform && cd raftaar-platform/integrations/shopify`.
3. Link the file to our app: `shopify app config link`. Sign in with the Partner account, pick the
   existing **Raftaar Express** app. The CLI writes the real `client_id` into your local copy;
   **do not commit that change**.
4. Deploy the config: `shopify app deploy` → confirm. This creates a new app version with the
   webhooks.
5. Check in the Dev Dashboard (https://dev.shopify.com/dashboard) → app → Versions: the latest
   version shows the 4 webhook topics.
6. Throw away the local change: `git checkout shopify.app.toml`.

## 2. Before an App Store listing (not needed for direct connections)

Checked against Shopify's App Store requirements (24 Dec 2026). Gaps in our build:

| Requirement                                                                                                                                                 | Status                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Mandatory compliance webhooks with HMAC (privacy)                                                                                                           | Done (this file + route).                                                                                         |
| Install starts from Shopify; never ask the merchant to type a shop domain (2.3.1)                                                                           | Done (T-544): the signed install link goes straight into OAuth; typing is only a fallback for direct connections. |
| OAuth right after install, redirect to app UI, repeat on reinstall (2.3.2–2.3.4)                                                                            | Mostly done; reinstall path to test.                                                                              |
| Expiring offline access tokens (3.1.2)                                                                                                                      | Done (T-544): expiring tokens with rotating refresh; old tokens migrated on first use.                            |
| Embedded app with latest App Bridge (2.2.3, wording says "all apps")                                                                                        | **To confirm with Shopify**; we are a standalone app.                                                             |
| Charges only through Shopify Billing (1.2.1)                                                                                                                | We do not charge through the app (shipping is billed by Raftaar per parcel); confirm with review.                 |
| Only needed scopes (3.2)                                                                                                                                    | Done (3 scopes).                                                                                                  |
| Listing: demo screencast (English), real screenshots, working test login without OTP, emergency contact, privacy policy (https://raftaarexpress.pk/privacy) | Founder to prepare once the gaps are closed.                                                                      |

Both gaps above were closed in T-544. Before submitting: confirm the embedded App Bridge
question with Shopify, test reinstall, and prepare the listing.

Sources: [Privacy law compliance](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance),
[App Store requirements](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements),
[Missing compliance webhooks check](https://shopify.dev/docs/apps/build/security/app-security-checks/missing-compliance-webhooks).
