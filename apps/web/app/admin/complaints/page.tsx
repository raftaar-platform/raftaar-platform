import type { Metadata } from "next";
import Link from "next/link";
import { ComplaintThread } from "../../../components/ComplaintThread";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { shortDate } from "../../../lib/cod-summary";
import { COMPLAINT_SELECT, isOpen, OUTCOMES, parseComplaints } from "../../../lib/complaints";
import { COMPLAINTS_TEXT } from "../../../lib/complaints-text";
import { requireVerifiedStaff } from "../../../lib/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { replyComplaint, resolveComplaint, takeComplaint } from "./actions";

export const metadata: Metadata = { title: "Complaints", robots: { index: false } };

const t = COMPLAINTS_TEXT.en;
const MESSAGES: Record<string, { tone: "success" | "danger"; text: string }> = {
  review: { tone: "success", text: "Complaint taken into review." },
  note: { tone: "success", text: "Reply sent to the seller." },
  resolved: { tone: "success", text: "Complaint closed; the seller can see the decision." },
  reason: { tone: "danger", text: "Write the decision for the seller (at least 5 characters)." },
  closed: { tone: "danger", text: "This complaint is already closed." },
  not_allowed: { tone: "danger", text: "Only admin or finance (with 2FA) can do this." },
  failed: { tone: "danger", text: "Could not save. Refresh and try again." },
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/** Admin complaint queue (T-110): open first (oldest first), then the last 20 closed. */
export default async function AdminComplaints({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/complaints");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const sp = await searchParams;
  const [open, closed] = await Promise.all([
    supabase
      .from("disputes")
      .select(COMPLAINT_SELECT)
      .in("status", ["OPEN", "UNDER_REVIEW"])
      .order("created_at")
      .limit(100),
    supabase
      .from("disputes")
      .select(COMPLAINT_SELECT)
      .in("status", ["RESOLVED", "REJECTED"])
      .order("resolved_at", { ascending: false })
      .limit(20),
  ]);
  const meId = user?.id ?? "";
  const list = [...parseComplaints(open.data, meId), ...parseComplaints(closed.data, meId)];
  const msg = MESSAGES[one(sp.ok) || one(sp.error)];
  const when = (iso: string) => shortDate(iso, "en");

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section rx-settings" style={{ paddingTop: 32 }}>
        <p>
          <Link href="/admin">← Admin home</Link>
        </p>
        <h1 className="rx-h2" style={{ margin: 0 }}>
          Complaints
        </h1>
        <p className="rx-lead">
          While a complaint is open, that parcel&apos;s payout is held. Close with a decision the
          seller can read; any compensation is paid by finance through the normal payout steps.
        </p>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        {list.length === 0 ? <p className="rx-field__hint">No complaints.</p> : null}
        {list.map((c) => (
          <ComplaintThread
            key={c.id}
            c={c}
            when={when}
            labels={{
              category: t.categories[c.category],
              status: t.status[c.status],
              you: "You",
              team: "Raftaar team",
              decision: t.decision,
              ...(c.outcome ? { outcome: t.outcomes[c.outcome] } : {}),
            }}
          >
            {isOpen(c.status) ? (
              <div className="rx-complaint__admin">
                {c.status === "OPEN" ? (
                  <form action={takeComplaint}>
                    <input type="hidden" name="dispute" value={c.id} />
                    <button type="submit" className="rx-btn rx-btn--primary rx-btn--sm">
                      Take into review
                    </button>
                  </form>
                ) : null}
                <form action={replyComplaint} className="rx-complaint__reply">
                  <input type="hidden" name="dispute" value={c.id} />
                  <input
                    name="note"
                    className="rx-input"
                    maxLength={2000}
                    placeholder="Reply to the seller"
                    required
                    aria-label="Reply to the seller"
                  />
                  <button type="submit" className="rx-btn rx-btn--secondary rx-btn--sm">
                    Send reply
                  </button>
                </form>
                <details>
                  <summary className="rx-btn rx-btn--secondary rx-btn--sm">
                    Close with a decision
                  </summary>
                  <form
                    action={resolveComplaint}
                    className="rx-kyc__form"
                    style={{ marginTop: 12 }}
                  >
                    <input type="hidden" name="dispute" value={c.id} />
                    <label className="rx-field">
                      <span className="rx-field__label">Outcome</span>
                      <select
                        name="outcome"
                        className="rx-input rx-select"
                        defaultValue="SELLER_COMPENSATED"
                      >
                        {OUTCOMES.map((o) => (
                          <option key={o} value={o}>
                            {t.outcomes[o]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="rx-field">
                      <span className="rx-field__label">Decision for the seller</span>
                      <textarea
                        name="note"
                        className="rx-input"
                        rows={3}
                        minLength={5}
                        maxLength={2000}
                        required
                      />
                    </label>
                    <button type="submit" className="rx-btn rx-btn--primary rx-btn--sm">
                      Close complaint
                    </button>
                  </form>
                </details>
              </div>
            ) : null}
          </ComplaintThread>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
