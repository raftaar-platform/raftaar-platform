import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";

import {
  corridorsFlowing,
  dailyUpdateText,
  goLiveChecks,
  type PilotDaily,
  whatsappLink,
} from "../../../lib/admin/pilot";
import { CARDS_FOR_ROLE } from "../../../lib/staff/sop-cards";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { rs } from "../../../lib/shared/format";

export const metadata: Metadata = { title: "Go-live", robots: { index: false } };
export const dynamic = "force-dynamic";

interface Corridor {
  id: string;
  origin: string;
  destination: string;
  operator: string | null;
  active: boolean;
  contract_active: boolean;
  delivered: number;
  in_flight: number;
}
interface Readiness {
  corridors: Corridor[];
  finance_users: number;
  riders_active: number;
  active_rate_card: boolean;
  open_alerts: number;
}
interface Trainee {
  is_rider: boolean;
  roles: string[] | null;
  results: Record<string, { passed: boolean }>;
}

const pkToday = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);

/** Pilot go-live gate and week-1 WhatsApp parallel run (T-202). */
export default async function GoLivePage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/go-live");
  const sp = await searchParams;
  const day = typeof sp.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : pkToday();
  const [ready, training, funnel, daily] = await Promise.all([
    supabase.rpc("go_live_readiness"),
    supabase.rpc("training_status"),
    supabase.rpc("pilot_funnel"),
    supabase.rpc("pilot_daily_updates", { p_day: day }),
  ]);
  if (ready.error || !ready.data) notFound();
  const r = ready.data as Readiness;
  const people = (training.data ?? []) as Trainee[];
  const needed = (p: Trainee) => [
    ...new Set(
      [...(p.roles ?? []), ...(p.is_rider ? ["rider"] : [])].flatMap(
        (x) => CARDS_FOR_ROLE[x] ?? [],
      ),
    ),
  ];
  const staffReady = people.filter((p) => needed(p).every((c) => p.results[c]?.passed)).length;
  const pilotsLive = ((funnel.data ?? []) as { stage: string }[]).filter(
    (p) => p.stage === "live",
  ).length;
  const checks = goLiveChecks({
    ...r,
    staff_ready: staffReady,
    staff_total: people.length,
    pilots_live: pilotsLive,
  });
  const allOk = checks.every((c) => c.ok);
  const flowing = corridorsFlowing(r.corridors);
  const updates = (daily.data ?? []) as PilotDaily[];
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Pilot go-live</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Runbook: docs/runbooks/pilot-go-live.md
        </p>

        <h2 className="rx-h3">Gate {allOk ? "✅ ready to start" : "⛔ not ready yet"}</h2>
        <ul>
          {checks.map((c) => (
            <li key={c.key}>
              {c.ok ? "✅" : "❌"} {c.label} <span className="rx-field__hint">({c.detail})</span>
            </li>
          ))}
          <li>
            ☐ Founder confirms paid hosting and database plans, and a backup restore was tested
            (T-009)
          </li>
        </ul>

        <h2 className="rx-h3">Corridors · {flowing} with deliveries end to end</h2>
        <ul>
          {r.corridors.map((c) => (
            <li key={c.id}>
              {c.origin} → {c.destination} {c.operator ? `· ${c.operator}` : ""} ·{" "}
              {c.active ? "active" : "inactive"} · contract{" "}
              {c.contract_active ? "active" : "missing"} · {c.delivered} delivered · {c.in_flight}{" "}
              on the way
            </li>
          ))}
        </ul>
        <p className="rx-field__hint">Done when two corridors show delivered parcels.</p>

        <h2 className="rx-h3">Week 1: WhatsApp update to each pilot seller</h2>
        <form method="get" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="rx-input" type="date" name="day" defaultValue={day} aria-label="Day" />
          <button type="submit" className="rx-btn rx-btn--secondary">
            Show
          </button>
        </form>
        <p className="rx-field__hint">
          Send each seller the day&apos;s numbers at closing. Ask them to reply if anything does not
          match their own list; log any mismatch as an incident.
        </p>
        <ul className="rx-crates__list">
          {updates.map((u) => (
            <li key={u.business_name} className="rx-crates__crate">
              <strong>{u.business_name}</strong> · booked {u.booked} · delivered {u.delivered} (
              {rs(u.cod_delivered_minor)}) · failed {u.failed} · on the way {u.open}
              <br />
              <a
                href={whatsappLink(u.contact_phone, dailyUpdateText(u, day))}
                target="_blank"
                rel="noopener noreferrer"
              >
                Send on WhatsApp
              </a>
            </li>
          ))}
          {updates.length === 0 ? <li>No approved pilot sellers yet.</li> : null}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
