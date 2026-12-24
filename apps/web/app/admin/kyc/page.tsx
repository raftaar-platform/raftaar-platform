import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { approvePayoutChange, reviewSeller } from "./actions";

export const metadata: Metadata = { title: "Seller review queue", robots: { index: false } };

interface QueueRow {
  seller_id: string;
  application_ref: string;
  business_name: string;
  city: string | null;
  phone: string | null;
  owner_name: string | null;
  owner_email: string | null;
  kyc_status: string;
  submitted_at: string | null;
  hours_waiting: number | null;
  overdue: boolean | null;
  flags: string[];
  cnic_last4: string | null;
  payout_method: string | null;
  payout_last4: string | null;
  ntn: string | null;
  strn: string | null;
  atl_status: string | null;
}

const FLAG_TEXT: Record<string, string> = {
  duplicate_cnic: "CNIC already used on another account",
  matches_rejected_phone: "Phone matches a rejected seller",
  matches_rejected_cnic: "CNIC matches a rejected seller",
  payout_changed: "Payout account changed after approval: payouts paused",
};

const MESSAGES: Record<string, string> = {
  approve: "Seller approved and emailed.",
  changes: "Changes requested; seller emailed.",
  reject: "Application rejected; seller emailed.",
  payout: "Payout account approved; payouts resume.",
  tier: "Choose a risk tier to approve.",
  reason: "Write a reason (at least 5 characters).",
  admin_only: "Only admins can review sellers.",
  bad_request: "Something was missing. Please try again.",
  failed: "The decision could not be saved. Refresh and try again.",
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export default async function KycQueuePage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/kyc");

  const { data: rows, error } = await supabase.rpc("seller_kyc_queue");
  if (error) {
    return (
      <>
        <SiteHeader />
        <main className="rx-container rx-section">
          <Banner tone="danger">{MESSAGES.admin_only}</Banner>
        </main>
        <SiteFooter />
      </>
    );
  }
  const queue = (rows ?? []) as QueueRow[];
  const ids = queue.map((r) => r.seller_id);
  const { data: docs } = ids.length
    ? await supabase
        .from("seller_documents")
        .select("seller_id, kind, file_path")
        .in("seller_id", ids)
    : { data: [] as { seller_id: string; kind: string; file_path: string }[] };
  // Short-lived signed links (10 minutes); the bucket stays private.
  const links = new Map<string, { kind: string; url: string }[]>();
  for (const d of docs ?? []) {
    const { data } = await supabase.storage.from("seller-kyc").createSignedUrl(d.file_path, 600);
    if (!data?.signedUrl) continue;
    const list = links.get(d.seller_id) ?? [];
    list.push({ kind: d.kind, url: data.signedUrl });
    links.set(d.seller_id, list);
  }
  const sp = await searchParams;
  const msg = MESSAGES[one(sp.ok) || one(sp.error)];
  const isError = Boolean(one(sp.error));

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <p style={{ margin: 0 }}>
          <Link href="/admin">← Admin home</Link>
        </p>
        <h1 className="rx-h2">Seller review queue</h1>
        <p className="rx-lead">
          Oldest first. Target: every application decided within 24 hours. Every decision is
          recorded with your name.
        </p>
        {msg ? <Banner tone={isError ? "danger" : "success"}>{msg}</Banner> : null}
        {queue.length === 0 ? <p style={{ marginTop: 24 }}>Nothing waiting for review.</p> : null}
        <div className="rx-kyc__steps">
          {queue.map((r) => (
            <article key={r.seller_id} className="rx-card">
              <div className="rx-kyc-step__head">
                <h2 className="rx-h3" style={{ margin: 0 }}>
                  {r.business_name}
                </h2>
                {r.overdue ? <span className="rx-tag rx-tag--brand">Over 24 hours</span> : null}
                {r.hours_waiting !== null ? (
                  <span className="rx-tag">{r.hours_waiting} h waiting</span>
                ) : null}
              </div>
              <dl className="rx-kyc-facts">
                <dt>Application</dt>
                <dd className="rx-ltr">{r.application_ref}</dd>
                <dt>Owner</dt>
                <dd>
                  {r.owner_name} · <span className="rx-ltr">{r.owner_email}</span>
                </dd>
                <dt>City</dt>
                <dd>{r.city}</dd>
                <dt>NTN / STRN</dt>
                <dd className="rx-ltr">
                  {r.ntn ?? "missing"} / {r.strn ?? "missing"}
                  {r.atl_status ? ` · ATL ${r.atl_status.toLowerCase().replace("_", " ")}` : ""}
                </dd>
                <dt>Phone</dt>
                <dd className="rx-ltr">{r.phone}</dd>
                <dt>CNIC</dt>
                <dd className="rx-ltr">••••{r.cnic_last4 ?? "----"}</dd>
                <dt>Payout</dt>
                <dd className="rx-ltr">
                  {r.payout_method} ••••{r.payout_last4 ?? "----"}
                </dd>
              </dl>
              {r.flags.length ? (
                <ul className="rx-kyc-flags">
                  {r.flags.map((f) => (
                    <li key={f}>{FLAG_TEXT[f] ?? f}</li>
                  ))}
                </ul>
              ) : null}
              <p>
                {(links.get(r.seller_id) ?? []).map((l) => (
                  <a
                    key={l.kind}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rx-btn rx-btn--secondary"
                    style={{ marginInlineEnd: 8 }}
                  >
                    Open {l.kind.replace("_", " ")}
                  </a>
                ))}
              </p>
              {r.kyc_status === "submitted" ? (
                <form action={reviewSeller} className="rx-kyc__fields">
                  <input type="hidden" name="seller" value={r.seller_id} />
                  <label className="rx-field__label" htmlFor={`note-${r.seller_id}`}>
                    Note to the seller (needed for changes or rejection)
                  </label>
                  <textarea
                    id={`note-${r.seller_id}`}
                    name="note"
                    className="rx-input"
                    rows={2}
                    maxLength={1000}
                  />
                  <div className="rx-kyc__file">
                    <select
                      name="tier"
                      className="rx-input rx-select"
                      defaultValue="C"
                      aria-label="Risk tier"
                    >
                      <option value="A">Tier A</option>
                      <option value="B">Tier B</option>
                      <option value="C">Tier C</option>
                    </select>
                    <button
                      type="submit"
                      name="decision"
                      value="approve"
                      className="rx-btn rx-btn--primary"
                    >
                      Approve
                    </button>
                    <button
                      type="submit"
                      name="decision"
                      value="changes"
                      className="rx-btn rx-btn--secondary"
                    >
                      Ask for changes
                    </button>
                    <button
                      type="submit"
                      name="decision"
                      value="reject"
                      className="rx-btn rx-btn--danger"
                    >
                      Reject
                    </button>
                  </div>
                </form>
              ) : null}
              {r.flags.includes("payout_changed") ? (
                <form action={approvePayoutChange} style={{ marginTop: 12 }}>
                  <input type="hidden" name="seller" value={r.seller_id} />
                  <button type="submit" className="rx-btn rx-btn--primary">
                    Approve new payout account
                  </button>
                </form>
              ) : null}
            </article>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
