import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { INCIDENT_MSG, parseQueue, SEVERITY_LABEL } from "../../../lib/hub/incidents-queue";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { closeIncident, noteIncident, reportIncident, takeIncident } from "./actions";

export const metadata: Metadata = { title: "Incidents", robots: { index: false } };
export const dynamic = "force-dynamic";

const pk = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString("en-PK", {
        timeZone: "Asia/Karachi",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

/** Incident queue (T-146, FL-26): report, take, note and close; most severe and overdue first. */
export default async function IncidentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/incidents");
  const [{ data, error }, { data: nodes }] = await Promise.all([
    supabase.rpc("incident_queue", { p_include_closed: false }),
    supabase.rpc("my_hub_nodes"),
  ]);
  if (error) notFound();
  const q = parseQueue(data);
  const mine = (Array.isArray(nodes) ? nodes : []) as { id: string; code: string }[];
  const sp = await searchParams;
  const r = typeof sp.r === "string" ? sp.r : "";
  const open = q.filter((i) => i.status !== "CLOSED");

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <h1 className="rx-h2">Incidents</h1>
        <p>
          <Link href="/admin">Back to admin</Link> · {open.length} open,{" "}
          {open.filter((i) => i.overdue).length} overdue. Critical incidents email every admin.
          Closed incidents stay here for 7 days; the full history is in the{" "}
          <Link href="/admin/audit">audit log</Link>.
        </p>
        {INCIDENT_MSG[r] ? (
          <Banner tone={r === "ok" || r === "reported" ? "success" : "danger"}>
            {INCIDENT_MSG[r]}
          </Banner>
        ) : null}

        {mine.length ? (
          <details className="rx-card" style={{ marginBottom: 16 }}>
            <summary className="rx-btn rx-btn--secondary">Report an incident</summary>
            <form action={reportIncident} className="rx-kyc__form" style={{ marginTop: 12 }}>
              <select name="node" className="rx-input rx-select" required>
                {mine.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.code}
                  </option>
                ))}
              </select>
              <select name="kind" className="rx-input rx-select">
                {["LOST", "DAMAGED", "ACCIDENT", "THEFT", "COD_SHORTAGE", "OTHER"].map((k) => (
                  <option key={k} value={k}>
                    {k.replace("_", " ").toLowerCase()}
                  </option>
                ))}
              </select>
              <select name="severity" className="rx-input rx-select" defaultValue="2">
                {([4, 3, 2, 1] as const).map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY_LABEL[s]}
                  </option>
                ))}
              </select>
              <textarea
                name="description"
                className="rx-input"
                rows={3}
                minLength={10}
                maxLength={2000}
                required
              />
              <button type="submit" className="rx-btn rx-btn--primary">
                Report
              </button>
            </form>
          </details>
        ) : null}

        {q.length === 0 ? <p className="rx-field__hint">No incidents.</p> : null}
        <ul className="rx-crates__list">
          {q.map((i) => (
            <li key={i.id} className="rx-card rx-crates__crate">
              <p className="rx-crates__head">
                <span className={`rx-chip ${i.severity >= 3 ? "rx-chip--danger" : ""}`}>
                  {SEVERITY_LABEL[i.severity]}
                </span>{" "}
                <strong>{i.kind.replace("_", " ")}</strong> · {i.status}
                {i.node ? ` · ${i.node}` : ""}
                {i.awb ? (
                  <>
                    {" "}
                    · <span className="rx-ltr">{i.awb}</span>
                  </>
                ) : null}
                {i.overdue ? <span className="rx-chip rx-chip--danger"> overdue</span> : null}
              </p>
              <p>{i.description}</p>
              <p className="rx-field__hint">
                Reported by {i.reportedBy} {pk(i.createdAt)} · due {pk(i.dueAt)}
                {i.assignedTo ? ` · with ${i.assignedToMe ? "you" : i.assignedTo}` : ""}
              </p>
              {i.notes.map((n, k) => (
                <p key={k} className="rx-field__hint">
                  {n.by} ({pk(n.at)}): {n.note}
                </p>
              ))}
              {i.status === "CLOSED" ? (
                <p className="rx-field__hint">Closed: {i.closingNote}</p>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {i.canWork && !i.assignedToMe ? (
                    <form action={takeIncident}>
                      <input type="hidden" name="id" value={i.id} />
                      <button type="submit" className="rx-btn rx-btn--secondary">
                        Take it
                      </button>
                    </form>
                  ) : null}
                  <form action={noteIncident} className="rx-crates__receive">
                    <input type="hidden" name="id" value={i.id} />
                    <input
                      className="rx-input"
                      name="note"
                      placeholder="Add a note"
                      minLength={3}
                      maxLength={2000}
                      required
                    />
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      Add note
                    </button>
                  </form>
                  {i.canWork ? (
                    <form action={closeIncident} className="rx-crates__receive">
                      <input type="hidden" name="id" value={i.id} />
                      <input
                        className="rx-input"
                        name="note"
                        placeholder="What was done"
                        minLength={5}
                        maxLength={2000}
                        required
                      />
                      <button type="submit" className="rx-btn rx-btn--primary">
                        Close
                      </button>
                    </form>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
