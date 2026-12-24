import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import {
  PILOT_NEXT_STEP,
  PILOT_STAGE_LABEL,
  PILOT_STAGES,
  type PilotStage,
  pilotInviteText,
  whatsappLink,
} from "../../../lib/admin/pilot";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { addPilot, removePilot } from "./actions";

export const metadata: Metadata = { title: "Pilot sellers", robots: { index: false } };
export const dynamic = "force-dynamic";

const MSG: Record<string, [string, "success" | "danger"]> = {
  ok: ["Pilot seller added.", "success"],
  removed: ["Removed from the pilot list.", "success"],
  email: ["Enter a valid email.", "danger"],
  business: ["Enter the business name (2 to 120 letters).", "danger"],
  phone: ["Phone must be a mobile number like 03001234567.", "danger"],
  exists: ["This email is already on the pilot list.", "danger"],
  failed: ["Could not save. Admins only, with two-step sign-in.", "danger"],
};
interface Pilot {
  id: string;
  email: string;
  business_name: string;
  contact_phone: string | null;
  city: string | null;
  notes: string | null;
  seller_no: number | null;
  parcels: number;
  last_booked_at: string | null;
  stage: PilotStage;
}

/** Pilot seller list and onboarding funnel (T-201). */
export default async function PilotPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/pilot");
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const [{ data, error }, { data: cities }] = await Promise.all([
    supabase.rpc("pilot_funnel"),
    supabase.from("cities").select("id, name").eq("country_code", "PK").order("name"),
  ]);
  if (error) notFound();
  const pilots = (data ?? []) as Pilot[];
  const count = (s: PilotStage) => pilots.filter((p) => p.stage === s).length;
  const live = count("live");
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Pilot sellers</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · Target: 10 to 20 sellers booking live.{" "}
          <strong>{live}</strong> live of {pilots.length} on the list. Guide: open orders go in with
          the <a href="/seller/book/bulk/template">bulk CSV template</a>.
        </p>
        {MSG[r] ? <Banner tone={MSG[r][1]}>{MSG[r][0]}</Banner> : null}
        <p className="rx-field__hint">
          {PILOT_STAGES.map((s) => `${PILOT_STAGE_LABEL[s]}: ${count(s)}`).join(" · ")}
        </p>

        <form
          action={addPilot}
          className="rx-card"
          style={{ display: "grid", gap: 8, maxWidth: 560 }}
        >
          <h2 className="rx-h3" style={{ margin: 0 }}>
            Add a pilot seller
          </h2>
          <input
            className="rx-input"
            name="business"
            placeholder="Business name"
            required
            maxLength={120}
          />
          <input
            className="rx-input"
            name="email"
            type="email"
            placeholder="Email they will sign up with"
            required
          />
          <input
            className="rx-input"
            name="phone"
            placeholder="WhatsApp number 03xxxxxxxxx (optional)"
            maxLength={20}
          />
          <select className="rx-input rx-select" name="city" defaultValue="" aria-label="City">
            <option value="">City (optional)</option>
            {(cities ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input className="rx-input" name="notes" placeholder="Notes (optional)" maxLength={500} />
          <button type="submit" className="rx-btn">
            Add
          </button>
        </form>

        <ul className="rx-crates__list">
          {pilots.map((p) => (
            <li key={p.id} className="rx-crates__crate">
              <strong>{p.business_name}</strong> · {PILOT_STAGE_LABEL[p.stage]}
              {p.seller_no ? (
                <span className="rx-field__hint"> · seller #{p.seller_no}</span>
              ) : null}
              <br />
              <span className="rx-field__hint">
                {p.email}
                {p.contact_phone ? ` · ${p.contact_phone}` : ""}
                {p.city ? ` · ${p.city}` : ""} · {p.parcels} parcels
                {p.last_booked_at ? ` · last booked ${p.last_booked_at.slice(0, 10)}` : ""}
              </span>
              <br />
              Next: {PILOT_NEXT_STEP[p.stage]}
              {p.notes ? <span className="rx-field__hint"> · {p.notes}</span> : null}
              <br />
              <a
                href={whatsappLink(p.contact_phone, pilotInviteText(p.business_name, p.email))}
                target="_blank"
                rel="noopener noreferrer"
              >
                Send invite on WhatsApp
              </a>{" "}
              <form action={removePilot} style={{ display: "inline" }}>
                <input type="hidden" name="id" value={p.id} />
                <button type="submit" className="rx-btn rx-btn--secondary">
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
