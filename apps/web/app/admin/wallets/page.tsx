import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";

import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { parseWallets, WALLET_RESULT } from "../../../lib/admin/wallets";
import { decideUnlock, lockWallet, releaseLock, requestUnlock } from "./actions";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Rider wallets", robots: { index: false } };
export const dynamic = "force-dynamic";

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-PK", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });

/** Riders near or over the cash limit, temporary unlocks and manual locks (T-142, two-person rule). */
export default async function WalletsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/wallets");
  const { data, error } = await supabase.rpc("wallet_watch");
  if (error) notFound();
  const rows = parseWallets(data);
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const msg = WALLET_RESULT[r];

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Rider wallets</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · A rider holding Rs 30,000 or more gets no COD
          parcels until the cash is deposited. In an emergency the hub manager can ask for an unlock
          until midnight (up to Rs 40,000, at most twice in 7 days); a different finance or admin
          person approves. Finance can lock a rider at once; releasing that lock needs a second
          person.
        </p>
        {msg ? (
          <Banner tone={r === "ok" || r === "requested" ? "success" : "danger"}>{msg}</Banner>
        ) : null}
        {rows.length === 0 ? (
          <p className="rx-field__hint">No rider is near the cash limit.</p>
        ) : null}
        <ul className="rx-crates__list">
          {rows.map((w) => (
            <li key={w.rider} className="rx-crates__crate rx-card">
              <p className="rx-crates__head">
                <strong>{w.name}</strong> · {w.node} · {rs(w.cashMinor)} ·{" "}
                <span className={`rx-chip ${w.status === "LOCKED" ? "rx-chip--danger" : ""}`}>
                  {w.status}
                </span>
                {w.unlocks7d ? (
                  <span className="rx-field__hint"> · {w.unlocks7d} unlock(s) in 7 days</span>
                ) : null}
              </p>

              {w.manualLock ? (
                <div>
                  <p>
                    <span className="rx-chip rx-chip--danger">Locked by finance</span>{" "}
                    {w.manualLock.reason}
                  </p>
                  {w.manualLock.releaseRequested ? (
                    w.manualLock.releaseRequestedByMe ? (
                      <p className="rx-field__hint">{WALLET_RESULT.requested}</p>
                    ) : (
                      <form action={releaseLock}>
                        <input type="hidden" name="rider" value={w.rider} />
                        <p className="rx-field__hint">
                          Release asked: {w.manualLock.releaseReason}
                        </p>
                        <button type="submit" className="rx-btn rx-btn--primary">
                          Confirm release
                        </button>
                      </form>
                    )
                  ) : (
                    <form action={releaseLock} className="rx-crates__receive">
                      <input type="hidden" name="rider" value={w.rider} />
                      <input
                        className="rx-input"
                        name="reason"
                        placeholder="Why release the lock"
                        required
                        minLength={5}
                      />
                      <button type="submit" className="rx-btn rx-btn--secondary">
                        Ask to release
                      </button>
                    </form>
                  )}
                </div>
              ) : null}

              {w.unlock ? (
                w.unlock.status === "ACTIVE" ? (
                  <p>
                    <span className="rx-chip">Unlocked until {time(w.unlock.until)}</span>{" "}
                    {w.unlock.reason}
                  </p>
                ) : w.unlock.requestedByMe ? (
                  <p className="rx-field__hint">
                    Unlock asked: waiting for a second person. {w.unlock.reason}
                  </p>
                ) : (
                  <form action={decideUnlock} className="rx-crates__receive">
                    <input type="hidden" name="override" value={w.unlock.id} />
                    <p>
                      Unlock asked until {time(w.unlock.until)}: {w.unlock.reason}
                    </p>
                    <button
                      type="submit"
                      name="approve"
                      value="yes"
                      className="rx-btn rx-btn--primary"
                    >
                      Approve
                    </button>
                    <button
                      type="submit"
                      name="approve"
                      value="no"
                      className="rx-btn rx-btn--secondary"
                    >
                      Reject
                    </button>
                  </form>
                )
              ) : w.status === "LOCKED" && !w.manualLock ? (
                <form action={requestUnlock} className="rx-crates__receive">
                  <input type="hidden" name="rider" value={w.rider} />
                  <input
                    className="rx-input"
                    name="reason"
                    placeholder="Why the rider cannot deposit today"
                    required
                    minLength={5}
                  />
                  <button type="submit" className="rx-btn rx-btn--secondary">
                    Ask for unlock until midnight
                  </button>
                </form>
              ) : null}

              {!w.manualLock ? (
                <details>
                  <summary className="rx-field__hint">Lock this rider (finance)</summary>
                  <form action={lockWallet} className="rx-crates__receive">
                    <input type="hidden" name="rider" value={w.rider} />
                    <input
                      className="rx-input"
                      name="reason"
                      placeholder="Reason"
                      required
                      minLength={5}
                    />
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      Lock now
                    </button>
                  </form>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
