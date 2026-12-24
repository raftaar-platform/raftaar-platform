import type { Metadata } from "next";
import Link from "next/link";
import { CHALLENGE_LIMITS } from "@raftaar/domain";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { EmptyRow } from "../../../components/ui/EmptyRow";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { cancelChallenge, createChallenge } from "./actions";

export const metadata: Metadata = { title: "Rewards", robots: { index: false } };
export const dynamic = "force-dynamic";

interface ChallengeRow {
  id: string;
  audience: "SELLER" | "RIDER";
  title_en: string;
  title_ur: string;
  target: number;
  bonus: number;
  starts_on: string;
  ends_on: string;
  cancelled: boolean;
  winners: number;
  points: number;
}

/** Admin: reward challenges and points outstanding (T-075). Points are not money. */
export default async function AdminRewards({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/rewards");
  const [{ data: list, error }, { data: out }] = await Promise.all([
    supabase.rpc("admin_reward_challenges"),
    supabase.rpc("reward_points_outstanding"),
  ]);
  const rows = (Array.isArray(list) ? list : []) as ChallengeRow[];
  const o = (out ?? {}) as { sellers?: number; riders?: number; expiring_30d?: number };
  const msg = typeof sp.msg === "string" ? sp.msg : null;

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32, maxWidth: 900 }}>
        <p>
          <Link href="/admin">← Admin</Link>
        </p>
        <h1 className="rx-h2">Rewards</h1>
        <p className="rx-muted">
          Points are for activity only: no chance, no paid entry, and they are not money. A
          challenge adds its bonus once to every seller or rider who reaches the target inside the
          dates (Pakistan time), checked every hour.
        </p>
        {msg ? <Banner tone="info">{msg}</Banner> : null}
        {error ? <Banner tone="warning">Only admins and finance can see rewards.</Banner> : null}

        <div
          className="rx-grid"
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}
        >
          <div className="rx-stat">
            <div className="rx-stat__label">Seller points live</div>
            <div className="rx-stat__value">{Number(o.sellers ?? 0).toLocaleString("en-PK")}</div>
          </div>
          <div className="rx-stat">
            <div className="rx-stat__label">Rider points live</div>
            <div className="rx-stat__value">{Number(o.riders ?? 0).toLocaleString("en-PK")}</div>
          </div>
          <div className="rx-stat">
            <div className="rx-stat__label">Expiring in 30 days</div>
            <div className="rx-stat__value">
              {Number(o.expiring_30d ?? 0).toLocaleString("en-PK")}
            </div>
          </div>
        </div>

        <h2 className="rx-h3">New challenge</h2>
        <form
          action={createChallenge}
          className="rx-card"
          style={{ padding: 16, display: "grid", gap: 12 }}
        >
          <label className="rx-field">
            <span className="rx-field__label">For</span>
            <select name="audience" className="rx-input" defaultValue="SELLER">
              <option value="SELLER">Sellers</option>
              <option value="RIDER">Riders</option>
            </select>
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Title (English)</span>
            <input
              name="title_en"
              className="rx-input"
              required
              minLength={3}
              maxLength={80}
              placeholder="Deliver 50 parcels in January"
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Title (Urdu)</span>
            <input
              name="title_ur"
              className="rx-input"
              dir="rtl"
              lang="ur"
              required
              minLength={3}
              maxLength={80}
              placeholder="جنوری میں 50 پارسل ڈیلیور کریں"
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Delivered parcels needed</span>
            <input
              name="target"
              type="number"
              className="rx-input"
              required
              min={1}
              max={CHALLENGE_LIMITS.maxTarget}
              defaultValue={50}
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Bonus points</span>
            <input
              name="bonus"
              type="number"
              className="rx-input"
              required
              min={1}
              max={CHALLENGE_LIMITS.maxBonus}
              defaultValue={200}
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Starts</span>
            <input name="starts" type="date" className="rx-input" required />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">
              Ends (at most {CHALLENGE_LIMITS.maxDays} days later)
            </span>
            <input name="ends" type="date" className="rx-input" required />
          </label>
          <button type="submit" className="rx-btn rx-btn--primary">
            Create challenge
          </button>
        </form>

        <h2 className="rx-h3">Challenges</h2>
        <div className="rx-table-wrap">
          <table className="rx-table">
            <thead>
              <tr>
                <th>Challenge</th>
                <th>For</th>
                <th>Dates</th>
                <th>Target</th>
                <th>Bonus</th>
                <th>Earned by</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? <EmptyRow cols={7} text="No challenges yet." /> : null}
              {rows.map((c) => (
                <tr key={c.id}>
                  <td data-label="Challenge">
                    {c.title_en}
                    <br />
                    <span className="rx-urdu" lang="ur" dir="rtl">
                      {c.title_ur}
                    </span>
                  </td>
                  <td data-label="For">{c.audience === "RIDER" ? "Riders" : "Sellers"}</td>
                  <td data-label="Dates" className="rx-ltr">
                    {c.starts_on} → {c.ends_on}
                  </td>
                  <td data-label="Target">{c.target}</td>
                  <td data-label="Bonus">+{c.bonus}</td>
                  <td data-label="Earned by">
                    {c.winners} ({c.points.toLocaleString("en-PK")} pts)
                  </td>
                  <td data-label="Action">
                    {c.cancelled ? (
                      "Cancelled"
                    ) : (
                      <form action={cancelChallenge}>
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" className="rx-btn rx-btn--secondary rx-btn--sm">
                          Cancel
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
