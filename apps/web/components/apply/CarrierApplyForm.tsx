"use client";

import { useActionState } from "react";
import { type CarrierApplyState, applyAsCarrier } from "../../app/apply/carrier/actions";
import { CARRIER_TEXT, TRAVEL_MODES, WEEKDAYS } from "../../lib/public/carrier-apply";
import { Banner } from "../ui/Feedback";

/** Community carrier details (T-300): name, mobile, route, days, travel mode, last 4 CNIC digits. */
export function CarrierApplyForm({
  lang,
  cities,
  defaultName,
}: {
  readonly lang: "en" | "ur";
  readonly cities: readonly { id: string; name: string }[];
  readonly defaultName: string;
}) {
  const t = CARRIER_TEXT[lang];
  const [state, action, pending] = useActionState<CarrierApplyState, FormData>(applyAsCarrier, {
    error: null,
  });
  const citySelect = (name: "from" | "to", label: string) => (
    <label className="rx-field" style={{ display: "grid", gap: 6, marginTop: 8 }}>
      <span className="rx-field__label">{label}</span>
      <select name={name} className="rx-input" required defaultValue="">
        <option value="" disabled>
          {label}
        </option>
        {cities.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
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
      {citySelect("from", t.from)}
      {citySelect("to", t.to)}
      <fieldset style={{ marginTop: 8 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.days}
        </legend>
        <div className="rx-plist__slots">
          {WEEKDAYS.map((d) => (
            <label key={d} className="rx-plist__slot">
              <input type="checkbox" name="days" value={d} /> {t.dayNames[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset style={{ marginTop: 8 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.mode}
        </legend>
        <div className="rx-plist__slots" role="radiogroup" aria-label={t.mode}>
          {TRAVEL_MODES.map((m, i) => (
            <label key={m} className="rx-plist__slot">
              <input type="radio" name="mode" value={m} defaultChecked={i === 0} /> {t.modes[m]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="rx-field" style={{ display: "grid", gap: 6, marginTop: 8 }}>
        <span className="rx-field__label">{t.cnic}</span>
        <input
          name="cnic"
          className="rx-input rx-ltr"
          dir="ltr"
          inputMode="numeric"
          pattern="[0-9]{4}"
          maxLength={4}
          required
          autoComplete="off"
        />
        <span className="rx-field__hint">{t.cnicHint}</span>
      </label>
      <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
        {pending ? t.working : t.apply}
      </button>
    </form>
  );
}
