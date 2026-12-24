import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { decide } from "./actions";

export const metadata: Metadata = { title: "Referrals", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Finance: referral rewards waiting for a decision, and the programme at a glance (T-074). */
export default async function AdminReferrals({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/referrals");
  const [{ data: refs }, { data: sellers }] = await Promise.all([
    supabase
      .from("seller_referrals")
      .select(
        "referred_seller_id, referrer_seller_id, status, flags, qualified_at, created_at, first_approved_by, first_note",
      )
      .order("created_at", { ascending: false })
      .limit(300),
    supabase.from("sellers").select("id, business_name").limit(1000),
  ]);
  const { data: rrefs } = await supabase
    .from("rider_referrals")
    .select("referred_rider_id, referrer_rider_id, status, flags, first_approved_by, first_note")
    .order("created_at", { ascending: false })
    .limit(300);
  const riderRows = (rrefs ?? []) as {
    referred_rider_id: string;
    referrer_rider_id: string;
    status: string;
    flags: string[];
    first_approved_by: string | null;
    first_note: string | null;
  }[];
  const riderIds = [
    ...new Set(riderRows.flatMap((r) => [r.referred_rider_id, r.referrer_rider_id])),
  ];
  const { data: people } = riderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", riderIds)
    : { data: [] };
  const riderName = new Map(
    ((people ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]),
  );
  const riderFlagged = riderRows.filter((r) => r.status === "HELD" && r.flags.length > 0);
  const riderCount = (s: string) => riderRows.filter((r) => r.status === s).length;
  const rows = (refs ?? []) as {
    referred_seller_id: string;
    referrer_seller_id: string;
    status: string;
    flags: string[];
    first_approved_by: string | null;
    first_note: string | null;
    qualified_at: string | null;
  }[];
  const name = new Map(
    ((sellers ?? []) as { id: string; business_name: string }[]).map((s) => [
      s.id,
      s.business_name,
    ]),
  );
  const flagged = rows.filter((r) => r.status === "HELD" && r.flags.length > 0);
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const msg = typeof sp.msg === "string" ? sp.msg : null;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 820 }}>
        <h1 className="rx-h2">Seller referrals</h1>
        <p>
          {rows.length} referrals · {count("PENDING")} getting started · {count("HELD")} on hold ·{" "}
          {count("RELEASED")} paid · {count("BLOCKED")} blocked · {count("EXPIRED")} expired
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}
        <h2 className="rx-h3">Waiting for finance ({flagged.length})</h2>
        {flagged.length === 0 ? <p>Nothing to decide.</p> : null}
        {flagged.map((r) => (
          <section
            key={r.referred_seller_id}
            className="rx-card rx-crates__box"
            style={{ marginBottom: 12 }}
          >
            <p>
              <strong>{name.get(r.referrer_seller_id)}</strong> invited{" "}
              <strong>{name.get(r.referred_seller_id)}</strong> · flags: {r.flags.join(", ")}
            </p>
            {r.first_approved_by ? (
              <p className="rx-muted">
                First approval given: “{r.first_note}”. Needs a second finance person.
              </p>
            ) : null}
            <form action={decide} style={{ display: "grid", gap: 8 }}>
              <input type="hidden" name="referred" value={r.referred_seller_id} />
              <input
                className="rx-input"
                name="note"
                required
                minLength={5}
                placeholder="What you checked"
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="rx-btn rx-btn--primary" type="submit" name="approve" value="1">
                  {r.first_approved_by ? "Second approval: pay Rs 1,000" : "Approve (1 of 2)"}
                </button>
                <button className="rx-btn" type="submit" name="approve" value="0">
                  Block
                </button>
              </div>
            </form>
          </section>
        ))}

        <h2 className="rx-h2" style={{ marginTop: 32 }}>
          Rider referrals
        </h2>
        <p>
          {riderRows.length} referrals · {riderCount("PENDING")} getting started ·{" "}
          {riderCount("HELD")} on hold · {riderCount("RELEASED")} paid · {riderCount("BLOCKED")}{" "}
          blocked · {riderCount("EXPIRED")} expired
        </p>
        <h3 className="rx-h3">Waiting for finance ({riderFlagged.length})</h3>
        {riderFlagged.length === 0 ? <p>Nothing to decide.</p> : null}
        {riderFlagged.map((r) => (
          <section
            key={r.referred_rider_id}
            className="rx-card rx-crates__box"
            style={{ marginBottom: 12 }}
          >
            <p>
              <strong>{riderName.get(r.referrer_rider_id)}</strong> invited{" "}
              <strong>{riderName.get(r.referred_rider_id)}</strong> · flags: {r.flags.join(", ")}
            </p>
            {r.first_approved_by ? (
              <p className="rx-muted">
                First approval given: “{r.first_note}”. Needs a second finance person.
              </p>
            ) : null}
            <form action={decide} style={{ display: "grid", gap: 8 }}>
              <input type="hidden" name="kind" value="rider" />
              <input type="hidden" name="referred" value={r.referred_rider_id} />
              <input
                className="rx-input"
                name="note"
                required
                minLength={5}
                placeholder="What you checked (e.g. cash handed in, slip number)"
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="rx-btn rx-btn--primary" type="submit" name="approve" value="1">
                  {r.first_approved_by ? "Second approval: pay Rs 1,500" : "Approve (1 of 2)"}
                </button>
                <button className="rx-btn" type="submit" name="approve" value="0">
                  Block
                </button>
              </div>
            </form>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
