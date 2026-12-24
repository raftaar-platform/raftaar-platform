import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { CARDS_FOR_ROLE, SOP_CARDS, type SopCardId } from "../../../lib/staff/sop-cards";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { recordCheck } from "./actions";

export const metadata: Metadata = { title: "Staff training", robots: { index: false } };
export const dynamic = "force-dynamic";

const MSG: Record<string, string> = {
  ok: "Saved.",
  self: "You cannot sign off your own check.",
  failed: "Could not save. Only admins or hub managers with two-step sign-in can record checks.",
};
interface Person {
  profile_id: string;
  name: string | null;
  is_rider: boolean;
  roles: string[] | null;
  results: Record<string, { passed: boolean; at: string }>;
}

/** Who has passed which SOP card before the pilot (T-200). */
export default async function TrainingPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/training");
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const { data, error } = await supabase.rpc("training_status");
  if (error) notFound();
  const people = (data ?? []) as Person[];
  const title = (id: string) => SOP_CARDS.find((c) => c.id === id)?.title.en ?? id;
  const needed = (p: Person): SopCardId[] => {
    const roles = [...(p.roles ?? []), ...(p.is_rider ? ["rider"] : [])];
    return [...new Set(roles.flatMap((x) => CARDS_FOR_ROLE[x] ?? []))];
  };
  const ready = people.filter((p) => needed(p).every((c) => p.results[c]?.passed)).length;
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Staff training</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · SOP cards: <Link href="/staff/sop">Urdu</Link>{" "}
          · <Link href="/staff/sop?lang=en">English</Link>. Each person passes the hands-on check on
          every card for their role before the pilot. <strong>{ready}</strong> of {people.length}{" "}
          ready.
        </p>
        {MSG[r] ? <Banner tone={r === "ok" ? "success" : "danger"}>{MSG[r]}</Banner> : null}
        <ul className="rx-crates__list">
          {people.map((p) => (
            <li key={p.profile_id} className="rx-crates__crate">
              <strong>{p.name ?? "—"}</strong>{" "}
              <span className="rx-field__hint">
                ({[...(p.roles ?? []), ...(p.is_rider ? ["rider"] : [])].join(", ")})
              </span>
              <ul>
                {needed(p).map((c) => {
                  const res = p.results[c];
                  return (
                    <li key={c}>
                      {res?.passed ? "✅" : res ? "❌" : "☐"} {title(c)}
                      {res ? (
                        <span className="rx-field__hint"> · {res.at.slice(0, 10)}</span>
                      ) : null}
                      <form
                        action={recordCheck}
                        style={{ display: "inline", marginInlineStart: 8 }}
                      >
                        <input type="hidden" name="profile" value={p.profile_id} />
                        <input type="hidden" name="card" value={c} />
                        <select
                          name="passed"
                          className="rx-input rx-select"
                          aria-label="Result"
                          defaultValue="yes"
                        >
                          <option value="yes">Passed</option>
                          <option value="no">Not yet</option>
                        </select>
                        <input
                          className="rx-input"
                          name="notes"
                          placeholder="Notes"
                          maxLength={500}
                          aria-label="Notes"
                        />
                        <button type="submit" className="rx-btn rx-btn--secondary">
                          Record
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
