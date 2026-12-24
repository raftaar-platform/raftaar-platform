"use client";

import { useActionState, useState } from "react";
import { type WalkerApplyState, applyAsWalker } from "../../app/apply/walker/actions";
import { RADIUS_CHOICES, WALKER_TEXT, WEEKDAYS, radiusText } from "../../lib/public/walker-apply";
import { Banner } from "../ui/Feedback";

/** Field screen: every choice is a full 48 px thumb target. */
const SLOT = { minHeight: 48 } as const;
const FIELD = { minHeight: 48 } as const;
const HOURS = Array.from({ length: 25 }, (_, h) => h);

/** Walking courier details (T-577): name, mobile, city and area, optional pin, radius, days, hours, CNIC. */
export function WalkerApplyForm({
  lang,
  cities,
  defaultName,
}: {
  readonly lang: "en" | "ur";
  readonly cities: readonly { id: string; name: string }[];
  readonly defaultName: string;
}) {
  const t = WALKER_TEXT[lang];
  const [state, action, pending] = useActionState<WalkerApplyState, FormData>(applyAsWalker, {
    error: null,
  });
  const [pin, setPin] = useState<{ lat: string; lng: string } | null>(null);
  const [pinError, setPinError] = useState(false);

  const locate = () => {
    setPinError(false);
    if (!("geolocation" in navigator)) return setPinError(true);
    navigator.geolocation.getCurrentPosition(
      (p) => setPin({ lat: p.coords.latitude.toFixed(3), lng: p.coords.longitude.toFixed(3) }),
      () => setPinError(true),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const hourSelect = (name: "from" | "to", label: string, def: number) => (
    <label className="rx-field" style={{ display: "grid", gap: 6 }}>
      <span className="rx-field__label">{label}</span>
      <select
        name={name}
        style={FIELD}
        className="rx-input rx-ltr"
        dir="ltr"
        defaultValue={def}
        required
      >
        {HOURS.filter((h) => (name === "from" ? h < 24 : h > 0)).map((h) => (
          <option key={h} value={h}>
            {h}:00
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
        style={FIELD}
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
        style={FIELD}
        className="rx-input rx-ltr"
        dir="ltr"
        inputMode="tel"
        aria-label={t.phone}
        placeholder={t.phone}
        required
        maxLength={16}
        autoComplete="tel"
      />
      <label className="rx-field" style={{ display: "grid", gap: 6, marginTop: 8 }}>
        <span className="rx-field__label">{t.city}</span>
        <select name="city" style={FIELD} className="rx-input" required defaultValue="">
          <option value="" disabled>
            {t.city}
          </option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <input
        name="area"
        style={FIELD}
        className="rx-input"
        dir="auto"
        aria-label={t.area}
        placeholder={t.area}
        required
        minLength={2}
        maxLength={80}
      />
      <div style={{ display: "grid", gap: 6, marginTop: 8, justifyItems: "start" }}>
        <button type="button" className="rx-btn rx-btn--secondary" style={FIELD} onClick={locate}>
          {pin ? `✓ ${t.pinSaved}` : t.pin}
        </button>
        <span className="rx-field__hint">{pinError ? t.pinFailed : t.pinHint}</span>
        <input type="hidden" name="lat" value={pin?.lat ?? ""} />
        <input type="hidden" name="lng" value={pin?.lng ?? ""} />
      </div>
      <fieldset style={{ marginTop: 8 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.radius}
        </legend>
        <div className="rx-plist__slots" role="radiogroup" aria-label={t.radius}>
          {RADIUS_CHOICES.map((m) => (
            <label key={m} className="rx-plist__slot" style={SLOT}>
              <input type="radio" name="radius" value={m} defaultChecked={m === 1000} />{" "}
              {radiusText(lang, m)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset style={{ marginTop: 8 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.days}
        </legend>
        <div className="rx-plist__slots">
          {WEEKDAYS.map((d) => (
            <label key={d} className="rx-plist__slot" style={SLOT}>
              <input type="checkbox" name="days" value={d} defaultChecked={d <= 6} />{" "}
              {t.dayNames[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 8 }}>
        {hourSelect("from", t.from, 9)}
        {hourSelect("to", t.to, 18)}
      </div>
      <label className="rx-field" style={{ display: "grid", gap: 6, marginTop: 8 }}>
        <span className="rx-field__label">{t.cnic}</span>
        <input
          name="cnic"
          style={FIELD}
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
      <button type="submit" className="rx-btn rx-btn--primary rx-btn--lg" disabled={pending}>
        {pending ? t.working : t.apply}
      </button>
    </form>
  );
}
