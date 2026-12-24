import type { Metadata } from "next";
import { PhotoPick } from "../../../components/ui/PhotoPick";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { Field, Input, Select } from "../../../components/ui/Field";
import { whatsapp } from "../../../lib/public/contact";
import { canEdit, loadOnboarding, stepsDone } from "../../../lib/seller/onboarding-data";
import { isOnboardingError, ONBOARDING_TEXT } from "../../../lib/seller/onboarding-text";
import { supabaseServer } from "../../../lib/supabase/server";
import {
  saveCnic,
  saveProfile,
  savePayout,
  saveTaxIds,
  submitForReview,
  uploadDocument,
} from "./actions";

export const metadata: Metadata = { title: "Open your seller account", robots: { index: false } };

interface Props {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

function Step({
  n,
  title,
  done,
  doneLabel,
  stepLabel,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  doneLabel: string;
  stepLabel: string;
  children: ReactNode;
}) {
  return (
    <section className="rx-card rx-kyc-step" aria-labelledby={`step-${n}`}>
      <div className="rx-kyc-step__head">
        <span className={`rx-kyc-step__num ${done ? "is-done" : ""}`} aria-hidden="true">
          {done ? "✓" : n}
        </span>
        <h2 id={`step-${n}`} className="rx-h3" style={{ margin: 0 }}>
          <span className="rx-sr-only">
            {stepLabel} {n}:{" "}
          </span>
          {title}
        </h2>
        {done ? <span className="rx-tag rx-tag--done">{doneLabel}</span> : null}
      </div>
      {children}
    </section>
  );
}

export default async function OnboardingPage({ searchParams }: Props) {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?mode=signup");

  const sp = await searchParams;
  const lang: "en" | "ur" = one(sp.lang) === "en" ? "en" : "ur";
  const t = ONBOARDING_TEXT[lang];
  const err = one(sp.error);
  const ok = one(sp.ok);
  const s = await loadOnboarding(supabase);
  const [p1, p2, p3, p4] = stepsDone(s);
  const editable = canEdit(s);
  const locked = !editable;
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const tone =
    s.kycStatus === "approved"
      ? "success"
      : s.kycStatus === "rejected"
        ? "danger"
        : s.kycStatus === "changes_requested"
          ? "warning"
          : "info";

  return (
    <>
      <SiteHeader />
      <main
        className="rx-container rx-section rx-kyc"
        lang={lang}
        dir={lang === "ur" ? "rtl" : "ltr"}
        style={{ paddingTop: 32 }}
      >
        <div className="rx-kyc__top">
          <h1 className="rx-h2" style={{ margin: 0 }}>
            {t.title}
          </h1>
          <Link
            href={`/seller/onboarding?lang=${lang === "ur" ? "en" : "ur"}`}
            className="rx-btn rx-btn--secondary"
          >
            {t.switchTo}
          </Link>
        </div>
        <p className="rx-lead">{t.lead}</p>

        <Banner tone={tone}>{t.status[s.kycStatus]}</Banner>
        {s.applicationRef ? (
          <div className="rx-ref-card">
            <div>
              <p className="rx-ref-card__label">{t.ref.label}</p>
              <p className="rx-ref-card__number rx-ltr">{s.applicationRef}</p>
              <p className="rx-ref-card__body">{t.ref.body}</p>
            </div>
            <a
              className="rx-btn rx-btn--secondary"
              href={whatsapp(
                `Assalam-o-Alaikum, my seller application number is ${s.applicationRef}.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.ref.ask}
            </a>
          </div>
        ) : null}
        {s.note && s.kycStatus !== "approved" ? (
          <p className="rx-kyc__note">
            <strong>{t.note}:</strong> {s.note}
          </p>
        ) : null}
        {isOnboardingError(err) ? (
          <div style={{ marginTop: 12 }}>
            <Banner tone="danger">{t.errors[err]}</Banner>
          </div>
        ) : null}
        {ok ? (
          <div style={{ marginTop: 12 }}>
            <Banner tone="success">{ok === "submitted" ? t.submitted : t.saved}</Banner>
          </div>
        ) : null}
        {s.kycStatus === "approved" ? (
          <p style={{ marginTop: 16 }}>
            <Link href={`/seller?lang=${lang}`} className="rx-btn rx-btn--brand rx-btn--lg">
              {t.toDashboard}
            </Link>
          </p>
        ) : null}

        <div className="rx-kyc__steps">
          <Step n={1} title={t.profile.title} done={p1} doneLabel={t.done} stepLabel={t.step}>
            <form action={saveProfile} className="rx-kyc__form">
              {hidden}
              <fieldset disabled={locked} className="rx-kyc__fields">
                <Field id="businessName" label={t.profile.name}>
                  <Input id="businessName" defaultValue={s.businessName} maxLength={160} required />
                </Field>
                <Field id="cityId" label={t.profile.city}>
                  <Select
                    id="cityId"
                    defaultValue={s.cityId}
                    options={[
                      { value: "", label: t.profile.chooseCity },
                      ...s.cities.map((c) => ({ value: c.id, label: c.name })),
                    ]}
                  />
                </Field>
                <Field id="pickupAddress" label={t.profile.address}>
                  <Input
                    id="pickupAddress"
                    defaultValue={s.pickupAddress}
                    maxLength={300}
                    required
                  />
                </Field>
                <Field id="phone" label={t.profile.phone}>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    defaultValue={s.phone}
                    autoComplete="tel"
                    required
                  />
                </Field>
                <button type="submit" className="rx-btn rx-btn--primary">
                  {t.profile.save}
                </button>
              </fieldset>
            </form>
          </Step>

          <Step n={2} title={t.cnic.title} done={p2} doneLabel={t.done} stepLabel={t.step}>
            <form action={saveCnic} className="rx-kyc__form">
              {hidden}
              <fieldset disabled={locked || !p1} className="rx-kyc__fields">
                <Field
                  id="cnic"
                  label={t.cnic.number}
                  hint={s.cnicLast4 ? `${t.done}: ••••${s.cnicLast4}` : t.cnic.hint}
                >
                  <Input id="cnic" inputMode="numeric" maxLength={15} autoComplete="off" required />
                </Field>
                <button type="submit" className="rx-btn rx-btn--primary">
                  {t.cnic.save}
                </button>
              </fieldset>
            </form>
            {(["cnic_front", "cnic_back"] as const).map((kind) => (
              <form key={kind} action={uploadDocument} className="rx-kyc__form rx-kyc__upload">
                {hidden}
                <input type="hidden" name="kind" value={kind} />
                <fieldset disabled={locked || !p1} className="rx-kyc__fields">
                  <span className="rx-field__label">
                    {kind === "cnic_front" ? t.cnic.front : t.cnic.back}{" "}
                    {s.docs[kind] ? (
                      <span className="rx-tag rx-tag--done">{t.cnic.uploaded}</span>
                    ) : null}
                  </span>
                  <p className="rx-field__hint">{t.cnic.fileHint}</p>
                  <div className="rx-kyc__file">
                    <PhotoPick
                      lang={lang}
                      name="file"
                      accept="image/jpeg,image/png"
                      primary={false}
                    />
                    <button type="submit" className="rx-btn rx-btn--secondary">
                      {t.cnic.upload}
                    </button>
                  </div>
                </fieldset>
              </form>
            ))}
          </Step>

          <Step n={3} title={t.payout.title} done={p3} doneLabel={t.done} stepLabel={t.step}>
            {s.payout ? (
              <p className="rx-field__hint">
                {t.payout.saved}:{" "}
                {t.payout.methods[s.payout.method as keyof typeof t.payout.methods] ??
                  s.payout.method}{" "}
                <span className="rx-ltr">••••{s.payout.last4}</span>
              </p>
            ) : null}
            <form action={savePayout} className="rx-kyc__form">
              {hidden}
              <fieldset
                disabled={!p1 || s.kycStatus === "submitted" || s.kycStatus === "rejected"}
                className="rx-kyc__fields"
              >
                <Field id="method" label={t.payout.method}>
                  <Select
                    id="method"
                    defaultValue={s.payout?.method ?? "raast"}
                    options={(["raast", "bank_transfer", "jazzcash", "easypaisa"] as const).map(
                      (m) => ({
                        value: m,
                        label: t.payout.methods[m],
                      }),
                    )}
                  />
                </Field>
                <Field id="title" label={t.payout.accountTitle}>
                  <Input id="title" maxLength={120} required />
                </Field>
                <Field id="bank" label={t.payout.bank}>
                  <Input id="bank" maxLength={80} />
                </Field>
                <Field id="number" label={t.payout.number} hint={t.payout.numberHint}>
                  <Input id="number" autoComplete="off" maxLength={34} required />
                </Field>
                <button type="submit" className="rx-btn rx-btn--primary">
                  {t.payout.save}
                </button>
              </fieldset>
            </form>
          </Step>

          <Step n={4} title={t.tax.title} done={p4} doneLabel={t.done} stepLabel={t.step}>
            <p className="rx-field__hint">{t.tax.body}</p>
            <form action={saveTaxIds} className="rx-kyc__form">
              {hidden}
              <fieldset disabled={locked}>
                <Field id="ntn" label={t.tax.ntn} hint={t.tax.ntnHint}>
                  <input
                    id="ntn"
                    name="ntn"
                    className="rx-input rx-ltr"
                    inputMode="numeric"
                    defaultValue={s.ntn}
                    required
                  />
                </Field>
                <Field id="strn" label={t.tax.strn} hint={t.tax.strnHint}>
                  <input
                    id="strn"
                    name="strn"
                    className="rx-input rx-ltr"
                    inputMode="numeric"
                    defaultValue={s.strn}
                    required
                  />
                </Field>
                <button type="submit" className="rx-btn rx-btn--primary">
                  {t.tax.save}
                </button>
              </fieldset>
            </form>
            <p>
              <a href="https://iris.fbr.gov.pk/" target="_blank" rel="noreferrer">
                {t.tax.register}
              </a>
            </p>
          </Step>

          <Step
            n={5}
            title={t.submit.title}
            done={s.kycStatus === "submitted" || s.kycStatus === "approved"}
            doneLabel={t.done}
            stepLabel={t.step}
          >
            <p className="rx-field__hint">{t.submit.body}</p>
            <form action={submitForReview}>
              {hidden}
              <button
                type="submit"
                className="rx-btn rx-btn--brand rx-btn--lg"
                disabled={!editable || !p1 || !p2 || !p3 || !p4}
              >
                {t.submit.button}
              </button>
            </form>
          </Step>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
