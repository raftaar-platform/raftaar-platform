import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../../components/SiteChrome";
import { Banner } from "../../../../components/ui/Feedback";

import { OUTCOMES } from "../../../../lib/public/complaints";
import { COMPLAINTS_TEXT } from "../../../../lib/public/complaints-text";
import { requireVerifiedStaff } from "../../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../../lib/supabase/server";
import { approveCompensation, decideAppeal } from "../actions";
import { rs } from "../../../../lib/shared/format";

export const metadata: Metadata = { title: "Evidence pack", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const arr = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const obj = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const t = COMPLAINTS_TEXT.en;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
const MSG: Record<string, string> = {
  approved: "Compensation approved and added to the seller's next payout.",
  appeal: "Appeal decided. The seller can see it.",
  maker_checker: "The person who proposed the compensation cannot approve it.",
  same_person: "The person who made the first decision cannot decide the appeal.",
  note: "Write a note of at least 5 characters.",
  cap: "Total compensation cannot be more than the parcel's value.",
  amount: "An amount fits only a compensated or partial outcome.",
  outcome: "Choose a real outcome for the appeal.",
  decided: "This appeal is already decided.",
};

/** Everything known about a complaint's parcel, for the reviewer (T-141, FL-21). */
export default async function EvidencePack({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await supabaseServer();
  await requireVerifiedStaff(supabase, `/admin/complaints/${id}`);
  const { data, error } = await supabase.rpc("dispute_evidence_pack", { p_dispute: id });
  if (error || !data) notFound();
  const sp = await searchParams;
  const msg = MSG[one(sp.ok) || one(sp.error)];
  const pack = obj(data);
  const d = obj(pack.dispute);
  const p = obj(pack.parcel);
  const proof = obj(pack.proof);
  const appeal = pack.appeal ? obj(pack.appeal) : null;

  const sign = async (bucket: string, path: unknown) => {
    if (typeof path !== "string" || !path) return null;
    const { data: s } = await supabase.storage.from(bucket).createSignedUrl(path, 600);
    return s?.signedUrl ?? null;
  };
  const podUrl = await sign("pod-photos", proof.photo);
  const notes = await Promise.all(
    arr(pack.notes).map(async (n) => ({
      by_seller: n.by_seller === true,
      at: n.at,
      note: n.note,
      url: await sign("dispute-evidence", n.evidence),
    })),
  );

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <p>
          <Link href="/admin/complaints">← Complaints</Link>
        </p>
        <h1 className="rx-h2">
          Evidence pack <span className="rx-ltr">{txt(d.ref)}</span>
        </h1>
        {msg ? <Banner tone={one(sp.ok) ? "success" : "danger"}>{msg}</Banner> : null}

        <section className="rx-card">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Complaint
          </h2>
          <p>
            {t.categories[txt(d.category) as keyof typeof t.categories] ?? txt(d.category)} ·{" "}
            {txt(d.status)} {d.outcome ? `· ${txt(d.outcome)}` : ""}
          </p>
          <p>{txt(d.description)}</p>
          {d.resolution_note ? (
            <p className="rx-field__hint">Decision: {txt(d.resolution_note)}</p>
          ) : null}
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Parcel <span className="rx-ltr">{txt(p.awb)}</span>
          </h2>
          <p>
            {txt(p.state)} · {txt(p.service)} · {txt(p.weight_g)} g · COD{" "}
            {rs(Number(p.cod_minor) || 0)} · declared {rs(Number(p.declared_minor) || 0)} · fee{" "}
            {rs(Number(p.fee_minor) || 0)}
          </p>
          <p className="rx-field__hint">
            Most compensation allowed in total: {rs(Number(p.cap_minor) || 0)}
          </p>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Proof of delivery
          </h2>
          {proof.method ? (
            <>
              <p>
                {txt(proof.method)} · {txt(proof.delivered_at).slice(0, 16).replace("T", " ")}
                {proof.receiver ? ` · received by ${txt(proof.receiver)}` : ""}
                {proof.lat
                  ? ` · GPS ${txt(proof.lat)}, ${txt(proof.lng)} (±${txt(proof.accuracy_m)} m)`
                  : ""}
              </p>
              {podUrl ? (
                <a href={podUrl} target="_blank" rel="noopener noreferrer">
                  Open delivery photo
                </a>
              ) : null}
            </>
          ) : (
            <p className="rx-field__hint">Not delivered.</p>
          )}
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Timeline
          </h2>
          <ol className="rx-ltr" dir="ltr">
            {arr(pack.events).map((e, i) => (
              <li key={i}>
                {txt(e.at).slice(0, 16).replace("T", " ")} · {txt(e.type)}
              </li>
            ))}
          </ol>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Messages and evidence
          </h2>
          {notes.length === 0 ? <p className="rx-field__hint">No messages.</p> : null}
          <ul>
            {notes.map((n, i) => (
              <li key={i}>
                {n.by_seller ? "Seller" : "Raftaar team"} ·{" "}
                {txt(n.at).slice(0, 16).replace("T", " ")}: {txt(n.note)}
                {n.url ? (
                  <>
                    {" "}
                    ·{" "}
                    <a href={n.url} target="_blank" rel="noopener noreferrer">
                      photo
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section className="rx-card" style={{ marginTop: 16 }}>
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            Compensation
          </h2>
          {arr(pack.compensations).length === 0 ? <p className="rx-field__hint">None.</p> : null}
          <ul>
            {arr(pack.compensations).map((c) => (
              <li key={txt(c.id)}>
                {txt(c.source)} · {rs(Number(c.amount_minor) || 0)} · {txt(c.status)}
                {c.paid_in ? " · in a payout" : ""}
                {c.status === "PENDING_APPROVAL" && !c.proposed_by_me ? (
                  <form
                    action={approveCompensation}
                    style={{ display: "inline", marginInlineStart: 8 }}
                  >
                    <input type="hidden" name="dispute" value={id} />
                    <input type="hidden" name="comp" value={txt(c.id)} />
                    <button type="submit" className="rx-btn rx-btn--primary rx-btn--sm">
                      Approve
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {appeal ? (
          <section className="rx-card" style={{ marginTop: 16 }}>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              Appeal ({txt(appeal.status)})
            </h2>
            <p>{txt(appeal.reason)}</p>
            {appeal.note ? <p className="rx-field__hint">Decision: {txt(appeal.note)}</p> : null}
            {appeal.status === "OPEN" && pack.first_resolver_is_me !== true ? (
              <form action={decideAppeal} className="rx-kyc__form">
                <input type="hidden" name="dispute" value={id} />
                <label className="rx-field">
                  <span className="rx-field__label">Final outcome</span>
                  <select
                    name="outcome"
                    className="rx-input rx-select"
                    defaultValue={txt(d.outcome)}
                  >
                    {OUTCOMES.filter((o) => o !== "WITHDRAWN").map((o) => (
                      <option key={o} value={o}>
                        {t.outcomes[o]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="rx-field">
                  <span className="rx-field__label">
                    Extra compensation (whole rupees, optional)
                  </span>
                  <input name="amount" className="rx-input rx-ltr" dir="ltr" inputMode="numeric" />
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
                <button type="submit" className="rx-btn rx-btn--primary">
                  Decide appeal (final)
                </button>
              </form>
            ) : appeal.status === "OPEN" ? (
              <p className="rx-field__hint">{MSG.same_person}</p>
            ) : null}
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
