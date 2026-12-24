import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { requireVerifiedStaff } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { reviewApplication, saveOpening } from "./actions";

export const metadata: Metadata = { title: "Careers admin", robots: { index: false } };

interface App {
  id: string;
  ref: string;
  opening: string;
  name: string;
  phone: string;
  email: string | null;
  city: string;
  education: string;
  experience: number;
  note: string | null;
  cv_path: string;
  status: string;
  review_note: string | null;
}
interface Opening {
  id: string;
  slug: string;
  role_kind: string;
  work_type: string;
  title_en: string;
  title_ur: string;
  summary_en: string;
  summary_ur: string;
  eligibility_en: string[];
  eligibility_ur: string[];
  apply_path: string | null;
  active: boolean;
  sort: number;
}

const MESSAGES: Record<string, string> = {
  reviewed: "Saved.",
  saved: "Opening saved.",
  bad_request: "Something was missing or invalid. Check the fields.",
  failed: "Could not save. Check every field (titles 3+ letters, summaries 10+) and try again.",
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

function OpeningForm({ o }: { readonly o?: Opening }) {
  return (
    <form action={saveOpening} className="rx-kyc__form">
      <input type="hidden" name="id" value={o?.id ?? ""} />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 12,
        }}
      >
        <label className="rx-field">
          <span>Slug (web address)</span>
          <input
            name="slug"
            className="rx-input rx-ltr"
            dir="ltr"
            defaultValue={o?.slug}
            required
            pattern="[a-z0-9][a-z0-9-]{2,59}"
          />
        </label>
        <label className="rx-field">
          <span>Role</span>
          <select name="role_kind" className="rx-input" defaultValue={o?.role_kind ?? "office"}>
            <option value="office">Office / support</option>
            <option value="hub_staff">Hub &amp; outlet staff</option>
            <option value="rider">Rider</option>
            <option value="outlet_partner">Outlet partner</option>
            <option value="hub_partner">Hub partner</option>
          </select>
        </label>
        <label className="rx-field">
          <span>Type</span>
          <select name="work_type" className="rx-input" defaultValue={o?.work_type ?? "job"}>
            <option value="job">Job</option>
            <option value="freelance">Freelance</option>
            <option value="job_or_freelance">Job or freelance</option>
            <option value="partner">Partner</option>
          </select>
        </label>
        <label className="rx-field">
          <span>Apply through</span>
          <select name="apply_path" className="rx-input" defaultValue={o?.apply_path ?? ""}>
            <option value="">Careers form (CV)</option>
            <option value="/apply/rider">Rider sign-up</option>
            <option value="/apply/outlet">Outlet application</option>
            <option value="/apply/hub">Hub application</option>
          </select>
        </label>
        <label className="rx-field">
          <span>Title (English)</span>
          <input
            name="title_en"
            className="rx-input"
            defaultValue={o?.title_en}
            required
            minLength={3}
          />
        </label>
        <label className="rx-field">
          <span>Title (Urdu)</span>
          <input
            name="title_ur"
            className="rx-input"
            dir="rtl"
            defaultValue={o?.title_ur}
            required
            minLength={3}
          />
        </label>
      </div>
      <label className="rx-field">
        <span>Summary (English)</span>
        <textarea
          name="summary_en"
          className="rx-input"
          rows={2}
          defaultValue={o?.summary_en}
          required
          minLength={10}
        />
      </label>
      <label className="rx-field">
        <span>Summary (Urdu)</span>
        <textarea
          name="summary_ur"
          className="rx-input"
          dir="rtl"
          rows={2}
          defaultValue={o?.summary_ur}
          required
          minLength={10}
        />
      </label>
      <label className="rx-field">
        <span>Who can apply (English, one per line)</span>
        <textarea
          name="eligibility_en"
          className="rx-input"
          rows={4}
          defaultValue={o?.eligibility_en.join("\n")}
        />
      </label>
      <label className="rx-field">
        <span>Who can apply (Urdu, one per line)</span>
        <textarea
          name="eligibility_ur"
          className="rx-input"
          dir="rtl"
          rows={4}
          defaultValue={o?.eligibility_ur.join("\n")}
        />
      </label>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          <input type="checkbox" name="active" defaultChecked={o?.active ?? true} /> Open (shown on
          /careers)
        </label>
        <label className="rx-field" style={{ maxWidth: 140 }}>
          <span>Order</span>
          <input name="sort" type="number" className="rx-input" defaultValue={o?.sort ?? 100} />
        </label>
        <button type="submit" className="rx-btn rx-btn--primary">
          {o ? "Save opening" : "Add opening"}
        </button>
      </div>
    </form>
  );
}

/** Careers admin: applications (CV link valid 10 minutes) and openings. */
export default async function CareersAdminPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, "/admin/careers");
  const [{ data, error }, { data: ops }] = await Promise.all([
    supabase.rpc("job_application_queue"),
    supabase.from("job_openings").select("*").order("sort"),
  ]);
  const apps = (Array.isArray(data) ? data : []) as App[];
  const openings = (ops ?? []) as Opening[];
  const links = await Promise.all(
    apps.map(
      async (a) =>
        (await supabase.storage.from("job-cvs").createSignedUrl(a.cv_path, 600)).data?.signedUrl ??
        null,
    ),
  );
  const sp = await searchParams;
  const key = one(sp.ok) || one(sp.error);
  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <p style={{ margin: 0 }}>
          <Link href="/admin">← Admin home</Link> · <Link href="/careers">View careers page</Link>
        </p>
        <h1 className="rx-h2">Careers</h1>
        {error ? <Banner tone="danger">Only admins can see applications.</Banner> : null}
        {MESSAGES[key] ? (
          <Banner tone={one(sp.error) ? "danger" : "success"}>{MESSAGES[key]}</Banner>
        ) : null}
        <h2 className="rx-h3">Applications</h2>
        <p className="rx-field__hint">
          Riders and partners apply through their own queues (Riders, Partners). This list is the
          careers form.
        </p>
        {apps.length === 0 && !error ? <p>No applications.</p> : null}
        {apps.map((a, i) => (
          <section key={a.id} className="rx-card" style={{ marginTop: 12 }}>
            <h3 className="rx-h3" style={{ marginTop: 0 }}>
              {a.ref} · {a.opening} · {a.status}
            </h3>
            <p>
              {a.name} ·{" "}
              <span className="rx-ltr" dir="ltr">
                {a.phone}
              </span>{" "}
              · {a.email ?? "—"} · {a.city}
              <br />
              {a.education} · {a.experience} yrs
              {links[i] ? (
                <>
                  {" "}
                  ·{" "}
                  <a href={links[i] ?? "#"} target="_blank" rel="noreferrer">
                    Open CV
                  </a>
                </>
              ) : null}
            </p>
            {a.note ? <p className="rx-field__hint">{a.note}</p> : null}
            {a.review_note ? <p className="rx-field__hint">Note: {a.review_note}</p> : null}
            {a.status === "NEW" || a.status === "SHORTLISTED" ? (
              <form
                action={reviewApplication}
                style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
              >
                <input type="hidden" name="id" value={a.id} />
                <input
                  name="note"
                  className="rx-input"
                  placeholder="Note (optional)"
                  maxLength={500}
                />
                {a.status === "NEW" ? (
                  <button
                    className="rx-btn rx-btn--secondary"
                    name="status"
                    value="SHORTLISTED"
                    type="submit"
                  >
                    Shortlist
                  </button>
                ) : null}
                <button
                  className="rx-btn rx-btn--primary"
                  name="status"
                  value="HIRED"
                  type="submit"
                >
                  Hired
                </button>
                <button
                  className="rx-btn rx-btn--secondary"
                  name="status"
                  value="REJECTED"
                  type="submit"
                >
                  Reject
                </button>
              </form>
            ) : null}
          </section>
        ))}
        <h2 className="rx-h3" style={{ marginTop: 32 }}>
          Openings
        </h2>
        {openings.map((o) => (
          <details key={o.id} className="rx-card" style={{ marginTop: 12 }}>
            <summary>
              <strong>{o.title_en}</strong> · {o.work_type} · {o.active ? "open" : "closed"}
            </summary>
            <OpeningForm o={o} />
          </details>
        ))}
        <details className="rx-card" style={{ marginTop: 12 }}>
          <summary>
            <strong>+ Add an opening</strong>
          </summary>
          <OpeningForm />
        </details>
      </main>
      <SiteFooter />
    </>
  );
}
