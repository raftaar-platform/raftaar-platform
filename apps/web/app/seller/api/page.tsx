import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ApiKeyForm } from "../../../components/seller/ApiKeyForm";
import { WebhookForm } from "../../../components/seller/WebhookForm";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { pkTime } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { disableWebhook, revokeKey } from "./actions";

export const metadata: Metadata = { title: "API keys", robots: { index: false } };
export const dynamic = "force-dynamic";

const EXAMPLE = `curl -X POST https://raftaarexpress.pk/api/v1/parcels \\
  -H "Authorization: Bearer rx_live_…" \\
  -H "Content-Type: application/json" \\
  -d '{"receiver_name":"Ali","receiver_phone":"+923001234567",
       "receiver_address":"House 5, Street 6, G-10","city":"Islamabad",
       "weight_grams":500,"cod_amount_minor":150000,
       "idempotency_key":"order-1001"}'`;

/** Seller: API keys for booking from their own system (T-302, ADR 0039). */
export default async function SellerApiPage() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roles } = await supabase
    .from("role_assignments")
    .select("role, seller_id")
    .eq("profile_id", user.id)
    .is("revoked_at", null);
  const own = (roles ?? []).find((r) => r.role === "seller_owner")?.seller_id as string | undefined;
  const any = (roles ?? []).find((r) => r.role === "seller_owner" || r.role === "seller_staff")
    ?.seller_id as string | undefined;
  if (!any) redirect("/seller/onboarding");
  const { data: keys } = await supabase
    .from("seller_api_keys")
    .select("id, name, prefix, created_at, last_used_at, revoked_at")
    .order("created_at", { ascending: false });
  const [{ data: hook }, { data: deliveries }] = await Promise.all([
    supabase.from("seller_webhooks").select("url, active").eq("seller_id", any).maybeSingle(),
    supabase
      .from("webhook_deliveries")
      .select("id, status, attempts, last_status, created_at, payload")
      .eq("seller_id", any)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  const wh = hook as { url: string; active: boolean } | null;
  const sent = (deliveries ?? []) as {
    id: string;
    status: string;
    attempts: number;
    last_status: number | null;
    created_at: string;
    payload: { data?: { awb?: string; state?: string } };
  }[];
  const rows = (keys ?? []) as {
    id: string;
    name: string;
    prefix: string;
    created_at: string;
    last_used_at: string | null;
    revoked_at: string | null;
  }[];

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 820 }}>
        <p>
          <Link href="/seller/settings">← Settings</Link>
        </p>
        <h1 className="rx-h2">API keys · بکنگ API</h1>
        <p className="rx-muted">
          Book parcels straight from your website, shop software or ERP. Same prices and rules as
          booking here; each request needs a key. 60 requests a minute per key.
        </p>
        {own ? <ApiKeyForm seller={own} /> : <p>Only the shop owner can make keys.</p>}

        <h2 className="rx-h3">Your keys</h2>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Key</th>
                <th>Last used</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? <EmptyRow cols={4} text="No keys yet." /> : null}
              {rows.map((k) => (
                <tr key={k.id}>
                  <td data-label="Name">{k.name}</td>
                  <td data-label="Key" className="rx-ltr">
                    {k.prefix}…
                  </td>
                  <td data-label="Last used">
                    {k.last_used_at ? pkTime(k.last_used_at) : "Never"}
                  </td>
                  <td data-label="">
                    {k.revoked_at ? (
                      "Revoked"
                    ) : own ? (
                      <form action={revokeKey}>
                        <input type="hidden" name="id" value={k.id} />
                        <button className="rx-btn" type="submit">
                          Revoke
                        </button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Shopify store?
          </h2>
          <p>
            Connect it once and book from your Shopify orders.{" "}
            <Link href="/seller/shopify">Connect Shopify →</Link>
          </p>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            WooCommerce shop?
          </h2>
          <p>
            Install our free plugin: book from any order with one click, tracking link in the
            customer&apos;s email, and orders marked completed when delivered.{" "}
            <a
              href="https://github.com/raftaar-platform/raftaar-platform/tree/main/integrations/woocommerce/raftaar-express"
              target="_blank"
              rel="noopener noreferrer"
            >
              Get the plugin
            </a>
          </p>
        </section>

        <h2 className="rx-h3">Webhooks</h2>
        <p className="rx-muted">
          We send a POST to your address each time one of your parcels changes state, signed with
          your secret (header <code className="rx-ltr">X-Raftaar-Signature</code>). Failed sends are
          retried for about half an hour.
          {wh ? (wh.active ? " Status: on." : " Status: off.") : null}
        </p>
        {own ? <WebhookForm seller={own} url={wh?.active ? wh.url : ""} /> : null}
        {own && wh?.active ? (
          <form action={disableWebhook} style={{ marginTop: 8 }}>
            <input type="hidden" name="seller" value={own} />
            <button className="rx-btn" type="submit">
              Turn off webhooks
            </button>
          </form>
        ) : null}
        {sent.length ? (
          <div className="rx-table-wrap" style={{ marginTop: 12 }}>
            <table className="rx-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Parcel</th>
                  <th>State</th>
                  <th>Sent</th>
                </tr>
              </thead>
              <tbody>
                {sent.map((d) => (
                  <tr key={d.id}>
                    <td data-label="When">{pkTime(d.created_at)}</td>
                    <td data-label="Parcel" className="rx-ltr">
                      {d.payload.data?.awb}
                    </td>
                    <td data-label="State">{d.payload.data?.state}</td>
                    <td data-label="Sent">
                      {d.status === "DELIVERED"
                        ? "Delivered"
                        : d.status === "FAILED"
                          ? "Failed"
                          : `Trying (${d.attempts})`}
                      {d.last_status ? ` · HTTP ${d.last_status}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <h2 className="rx-h3">Book a parcel</h2>
        <pre
          className="rx-card rx-ltr"
          style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
        >
          {EXAMPLE}
        </pre>
        <p className="rx-muted">
          Amounts are in paisa (Rs 1,500 = 150000). Sending the same <code>idempotency_key</code>{" "}
          again returns the same parcel instead of booking twice. Track with{" "}
          <code className="rx-ltr">GET /api/v1/parcels/REPK…</code>. Full guide: docs/api/v1.md in
          our public code.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
