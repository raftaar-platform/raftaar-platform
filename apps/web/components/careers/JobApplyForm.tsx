"use client";

import { useActionState } from "react";
import { applyForJob, type CareerState } from "../../app/careers/actions";
import { CAREERS_TEXT, type Lang } from "../../lib/public/careers";
import { Banner } from "../ui/Feedback";
import { PhotoPick } from "../ui/PhotoPick";

/** Careers form (office and hub staff openings). The server checks everything again. */
export function JobApplyForm({
  lang,
  opening,
  name,
  cities,
}: {
  readonly lang: Lang;
  readonly opening: string;
  readonly name: string;
  readonly cities: readonly { readonly id: string; readonly name: string }[];
}) {
  const t = CAREERS_TEXT[lang];
  const [state, action, pending] = useActionState<CareerState, FormData>(applyForJob, {
    error: null,
  });
  if (state.ref) return <Banner tone="success">{t.sent(state.ref)}</Banner>;
  return (
    <form action={action} className="rx-kyc__form">
      <h2 className="rx-h3" style={{ marginTop: 0 }}>
        {t.form}
      </h2>
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}
      <input type="hidden" name="opening" value={opening} />
      <label className="rx-field">
        <span>{t.yourName}</span>
        <input
          name="name"
          className="rx-input"
          dir="auto"
          defaultValue={name}
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
        />
      </label>
      <label className="rx-field">
        <span>{t.phone}</span>
        <input
          name="phone"
          className="rx-input rx-ltr"
          dir="ltr"
          inputMode="tel"
          required
          autoComplete="tel"
          placeholder="0300 1234567"
        />
      </label>
      <label className="rx-field">
        <span>{t.city}</span>
        <select name="city" className="rx-input" required defaultValue="">
          <option value="" disabled>
            —
          </option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="rx-field">
        <span>{t.education}</span>
        <input
          name="education"
          className="rx-input"
          dir="auto"
          required
          minLength={2}
          maxLength={120}
        />
      </label>
      <label className="rx-field">
        <span>{t.experience}</span>
        <input
          name="experience"
          type="number"
          min={0}
          max={50}
          defaultValue={0}
          className="rx-input rx-ltr"
          dir="ltr"
          required
        />
      </label>
      <div className="rx-field">
        <span>{t.cv}</span>
        <PhotoPick
          lang={lang}
          name="cv"
          accept="application/pdf,image/jpeg,image/png"
          primary={false}
        />
      </div>
      <label className="rx-field">
        <span>{t.note}</span>
        <textarea name="note" className="rx-input" dir="auto" rows={3} maxLength={1000} />
      </label>
      <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
        {t.submit}
      </button>
    </form>
  );
}
