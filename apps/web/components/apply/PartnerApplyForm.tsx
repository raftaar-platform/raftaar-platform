"use client";

import { useActionState } from "react";
import { applyAsPartner, type PartnerState } from "../../app/apply/partner-actions";
import { PARTNER_TEXT, type PartnerKind } from "../../lib/public/partner-apply";
import { Banner } from "../ui/Feedback";

/** Outlet / hub partner application form (T-127 / T-128). */
export function PartnerApplyForm({
  lang,
  kind,
  cities,
  defaultName,
}: {
  readonly lang: "en" | "ur";
  readonly kind: PartnerKind;
  readonly cities: readonly { id: string; name: string }[];
  readonly defaultName: string;
}) {
  const t = PARTNER_TEXT[lang];
  const [state, action, pending] = useActionState<PartnerState, FormData>(applyAsPartner, {
    error: null,
  });
  return (
    <form action={action} className="rx-kyc__form">
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}
      <input type="hidden" name="kind" value={kind} />
      <input
        name="business"
        className="rx-input"
        dir="auto"
        aria-label={t.business[kind]}
        placeholder={t.business[kind]}
        required
        maxLength={120}
      />
      <input
        name="contact"
        className="rx-input"
        dir="auto"
        aria-label={t.contact}
        placeholder={t.contact}
        defaultValue={defaultName}
        required
        maxLength={120}
        autoComplete="name"
      />
      <input
        name="phone"
        className="rx-input rx-ltr"
        dir="ltr"
        inputMode="tel"
        aria-label={t.phone}
        placeholder={t.phone}
        required
        maxLength={16}
        autoComplete="tel"
      />
      <select name="city" className="rx-input" aria-label={t.city} required defaultValue="">
        <option value="" disabled>
          {t.city}
        </option>
        {cities.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <textarea
        name="address"
        className="rx-input"
        dir="auto"
        aria-label={t.address[kind]}
        placeholder={t.address[kind]}
        required
        minLength={10}
        maxLength={500}
        rows={2}
      />
      <input
        name="cnic"
        className="rx-input rx-ltr"
        dir="ltr"
        inputMode="numeric"
        aria-label={t.cnic}
        placeholder="35202-1234567-1"
        required
        maxLength={15}
        autoComplete="off"
      />
      <p className="rx-field__hint">{t.cnic}</p>
      {kind === "hub" ? (
        <>
          <input
            name="area"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="numeric"
            aria-label={t.area}
            placeholder={t.area}
            required
          />
          <input
            name="staff"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="numeric"
            aria-label={t.staff}
            placeholder={t.staff}
            required
          />
        </>
      ) : null}
      <input
        name="note"
        className="rx-input"
        dir="auto"
        aria-label={t.note}
        placeholder={t.note}
        maxLength={500}
      />
      <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
        {pending ? t.working : t.submit}
      </button>
    </form>
  );
}
