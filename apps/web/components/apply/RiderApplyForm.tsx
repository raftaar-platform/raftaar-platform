"use client";

import { useActionState } from "react";
import { type ApplyState, applyAsRider } from "../../app/apply/rider/actions";
import { APPLY_TEXT, VEHICLES } from "../../lib/public/rider-apply";
import { Banner } from "../ui/Feedback";

/** Rider details (T-126): name, mobile, city, vehicle. */
export function RiderApplyForm({
  lang,
  cities,
  defaultName,
}: {
  readonly lang: "en" | "ur";
  readonly cities: readonly { id: string; name: string }[];
  readonly defaultName: string;
}) {
  const t = APPLY_TEXT[lang];
  const [state, action, pending] = useActionState<ApplyState, FormData>(applyAsRider, {
    error: null,
  });
  return (
    <form action={action} className="rx-kyc__form">
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}
      <input
        name="name"
        className="rx-input"
        dir="auto"
        aria-label={t.name}
        placeholder={t.name}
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
      <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.vehicle}
        </legend>
        <div className="rx-plist__slots" role="radiogroup" aria-label={t.vehicle}>
          {VEHICLES.map((v, i) => (
            <label key={v} className="rx-plist__slot">
              <input type="radio" name="vehicle" value={v} defaultChecked={i === 0} />{" "}
              {t.vehicles[v]}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
        {pending ? t.working : t.apply}
      </button>
    </form>
  );
}
