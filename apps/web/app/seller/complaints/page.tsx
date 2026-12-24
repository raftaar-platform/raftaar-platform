import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ComplaintThread } from "../../../components/ComplaintThread";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { SellerNav } from "../../../components/seller/SellerNav";
import { Banner } from "../../../components/ui/Feedback";
import { Field, Input, Select } from "../../../components/ui/Field";
import { BOOKING_TEXT } from "../../../lib/booking/booking-text";
import { shortDate } from "../../../lib/seller/cod-summary";
import {
  CATEGORIES,
  COMPLAINT_SELECT,
  isComplaintError,
  canAppeal,
  isOpen,
  parseComplaints,
} from "../../../lib/public/complaints";
import { COMPLAINTS_TEXT } from "../../../lib/public/complaints-text";
import { supabaseServer } from "../../../lib/supabase/server";
import { addComplaintNote, appealComplaint, openComplaint } from "./actions";
import { PhotoPick } from "../../../components/ui/PhotoPick";
import { rs } from "../../../lib/shared/format";
import { parseProblemReports, PROBLEM_TEXT } from "../../../lib/public/problem-report";

export const metadata: Metadata = { title: "Complaints", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Seller complaints (T-110): open one with a reference number, follow every reply. */
export default async function ComplaintsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const lang = one(sp.lang) === "en" ? "en" : "ur";
  const t = COMPLAINTS_TEXT[lang];
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("disputes")
    .select(COMPLAINT_SELECT)
    .order("created_at", { ascending: false })
    .limit(50);
  const list = parseComplaints(data, user.id);
  const { data: reportData } = await supabase.rpc("my_parcel_problems");
  const reports = parseProblemReports(reportData);
  const pt = PROBLEM_TEXT[lang];
  const RT = {
    en: {
      h: "Buyer reports",
      lead: "Buyers can report a problem from the tracking page. These do not hold your payout. Our team follows up; please help them.",
      open: "Open",
      closed: "Closed",
    },
    ur: {
      h: "خریداروں کی رپورٹس",
      lead: "خریدار ٹریکنگ صفحے سے مسئلہ رپورٹ کر سکتے ہیں۔ اس سے آپ کی ادائیگی نہیں رکتی۔ ہماری ٹیم رابطہ کرتی ہے، ان کی مدد کریں۔",
      open: "کھلی",
      closed: "بند",
    },
  }[lang];
  const err = one(sp.error);
  const ok = one(sp.ok);
  const prefill = one(sp.awb) ?? "";
  const other = lang === "ur" ? "en" : "ur";
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const when = (iso: string) => shortDate(iso, lang);

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-section" style={{ paddingTop: 32 }}>
        <div className="rx-dash" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
          <SellerNav lang={lang} active="complaints" />
          <div className="rx-dash__main rx-settings">
            <div className="rx-book__head">
              <h1 className="rx-h2" style={{ margin: 0 }}>
                {t.title}
              </h1>
              <Link
                className="rx-langswitch"
                lang={other}
                href={`/seller/complaints?lang=${other}`}
              >
                {BOOKING_TEXT[lang].switchTo}
              </Link>
            </div>
            <p className="rx-lead">{t.lead}</p>
            {isComplaintError(err) ? <Banner tone="danger">{t.errors[err]}</Banner> : null}
            {ok === "opened" || ok === "note" || ok === "appealed" ? (
              <Banner tone="success">{t.ok[ok]}</Banner>
            ) : null}

            <section className="rx-card" aria-labelledby="new-h">
              <h2 id="new-h" className="rx-h3" style={{ marginTop: 0 }}>
                {t.newTitle}
              </h2>
              <form action={openComplaint} className="rx-kyc__form">
                {hidden}
                <Field id="awb" label={t.awb} hint={t.awbHint}>
                  <Input id="awb" defaultValue={prefill} maxLength={20} required />
                </Field>
                <Field id="category" label={t.category}>
                  <Select
                    id="category"
                    defaultValue="DAMAGED"
                    options={CATEGORIES.map((c) => ({ value: c, label: t.categories[c] }))}
                  />
                </Field>
                <div className="rx-field">
                  <label htmlFor="description" className="rx-field__label">
                    {t.description}
                  </label>
                  <textarea
                    id="description"
                    name="description"
                    className="rx-input"
                    rows={4}
                    minLength={10}
                    maxLength={2000}
                    required
                  />
                  <p className="rx-field__hint">{t.descriptionHint}</p>
                </div>
                <p className="rx-field__hint">{t.holdNote}</p>
                <button type="submit" className="rx-btn rx-btn--primary">
                  {t.send}
                </button>
              </form>
            </section>

            {reports.length > 0 ? (
              <section aria-labelledby="buyer-reports-h">
                <h2 id="buyer-reports-h" className="rx-h3">
                  {RT.h}
                </h2>
                <p className="rx-field__hint">{RT.lead}</p>
                {reports.map((r) => (
                  <article key={r.id} className="rx-card rx-problem__item">
                    <p style={{ margin: 0 }}>
                      <strong className="rx-ltr">{r.ref}</strong> ·{" "}
                      <span className="rx-ltr">{r.awb}</span> ·{" "}
                      <span className={`rx-chip${r.status === "OPEN" ? " rx-chip--danger" : ""}`}>
                        {r.status === "OPEN" ? RT.open : RT.closed}
                      </span>
                    </p>
                    <p style={{ margin: "6px 0" }}>
                      {pt.reasons[r.reason]} · {when(r.created_at)}
                    </p>
                    {r.note ? (
                      <p className="rx-problem__note" dir="auto">
                        {r.note}
                      </p>
                    ) : null}
                    {r.closing_note ? <p className="rx-field__hint">{r.closing_note}</p> : null}
                  </article>
                ))}
              </section>
            ) : null}

            <h2 className="rx-h3">{t.list}</h2>
            {list.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
            {list.map((c) => (
              <ComplaintThread
                key={c.id}
                c={c}
                showSeller={false}
                when={when}
                labels={{
                  category: t.categories[c.category],
                  status: t.status[c.status],
                  you: t.you,
                  team: t.team,
                  decision: t.decision,
                  ...(c.outcome ? { outcome: t.outcomes[c.outcome] } : {}),
                }}
              >
                {isOpen(c.status) ? (
                  <form action={addComplaintNote} className="rx-complaint__reply">
                    {hidden}
                    <input type="hidden" name="dispute" value={c.id} />
                    <label className="rx-sr-only" htmlFor={`note-${c.id}`}>
                      {t.addNote}
                    </label>
                    <input
                      id={`note-${c.id}`}
                      name="note"
                      className="rx-input"
                      maxLength={2000}
                      placeholder={t.addNote}
                      required
                    />
                    <div className="rx-field">
                      <span className="rx-field__label">{t.photo}</span>
                      <PhotoPick
                        lang={lang}
                        name="evidence"
                        accept="image/jpeg,image/png"
                        primary={false}
                      />
                    </div>
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      {t.noteSend}
                    </button>
                  </form>
                ) : null}
                {c.compensationMinor > 0 ? (
                  <p className="rx-field__hint">{t.compensation(rs(c.compensationMinor))}</p>
                ) : null}
                {c.appeal ? (
                  <p className="rx-field__hint">
                    {t.appealStatus[c.appeal.status] ?? c.appeal.status}
                    {c.appeal.note ? `: ${c.appeal.note}` : ""}
                  </p>
                ) : null}
                {canAppeal(c) ? (
                  <details>
                    <summary className="rx-btn rx-btn--secondary">{t.appeal}</summary>
                    <form
                      action={appealComplaint}
                      className="rx-kyc__form"
                      style={{ marginTop: 12 }}
                    >
                      {hidden}
                      <input type="hidden" name="dispute" value={c.id} />
                      <p className="rx-field__hint">{t.appealHint}</p>
                      <textarea
                        name="reason"
                        className="rx-input"
                        rows={3}
                        minLength={10}
                        maxLength={2000}
                        required
                      />
                      <button type="submit" className="rx-btn rx-btn--primary">
                        {t.appealSend}
                      </button>
                    </form>
                  </details>
                ) : null}
              </ComplaintThread>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
