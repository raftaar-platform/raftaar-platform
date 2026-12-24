import { NextResponse } from "next/server";
import { shopifyConfig } from "../../../../lib/shopify/config";
import { shopDomain, webhookHmacOk } from "../../../../lib/shopify/oauth";
import { supabaseServer } from "../../../../lib/supabase/server";
import { webhookAction } from "../../../../lib/shopify/webhooks";

export const dynamic = "force-dynamic";

/**
 * Shopify webhooks (T-303): app/uninstalled and the three mandatory privacy topics
 * (integrations/shopify/shopify.app.toml). Signature checked first (401 if wrong); every
 * signed request gets 200 at once. What each topic does: lib/shopify/webhooks.ts. The database
 * checks the signature again (T-204), so its redact function cannot be called directly.
 */
export async function POST(req: Request): Promise<NextResponse> {
  const cfg = shopifyConfig();
  if (!cfg) return new NextResponse(null, { status: 503 });
  const raw = await req.text();
  if (raw.length > 100_000) return new NextResponse(null, { status: 413 });
  const hmac = req.headers.get("x-shopify-hmac-sha256") ?? "";
  const ok = await webhookHmacOk(raw, hmac, cfg.clientSecret);
  if (!ok) return new NextResponse(null, { status: 401 });
  const topic = req.headers.get("x-shopify-topic") ?? "";
  const shop = shopDomain(req.headers.get("x-shopify-shop-domain") ?? "");
  if (shop && webhookAction(topic) === "forget_shop") {
    const supabase = await supabaseServer();
    await supabase.rpc("shopify_shop_redact", { p_shop: shop, p_body: raw, p_hmac: hmac });
  }
  return new NextResponse(null, { status: 200 });
}
