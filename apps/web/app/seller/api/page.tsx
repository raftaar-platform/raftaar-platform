import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { ApiKeyForm } from "../../../components/seller/ApiKeyForm";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { pkTime } from "../../../lib/shared/format";
import { supabaseServer } from "../../../lib/supabase/server";
import { revokeKey } from "./actions";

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
