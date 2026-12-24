"use client";

import { useActionState, useEffect, useState } from "react";
import { bookHomePickup, previewHomePickup, type SendState } from "../../app/send/actions";
import type { QuoteView } from "../../lib/booking/booking";
import { SLOTS } from "../../lib/public/customer-pickup";
import { SEND_TEXT } from "../../lib/public/customer-pickup-text";
import { Banner } from "../ui/Feedback";

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;

/** Customer home-pickup form (T-122). One booking key per page load makes a double tap safe. */
export function SendForm({
  lang,
  cities,
  dates,
  bookingKey,
  defaultName,
}: {
  readonly lang: "en" | "ur";
  readonly cities: readonly { id: string; name: string }[];
  readonly dates: readonly string[];
  readonly bookingKey: string;
  readonly defaultName: string;
}) {
  const t = SEND_TEXT[lang];
  const [state, action, pending] = useActionState<SendState, FormData>(bookHomePickup, {
    error: null,
  });
  const [f, setF] = useState({ from: "", to: "", weight: "" });
  const [quote, setQuote] = useState<QuoteView | null>(null);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      void previewHomePickup({ from: f.from, to: f.to, weightKg: f.weight }).then((q) => {
        if (live) setQuote(q);
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [f]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const cityOptions = (
    <>
      <option value="" disabled>
        —
      </option>
      {cities.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </>
  );
  const dayLabel = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === "ur" ? "ur-PK" : "en-PK", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });

  return (
    <form action={action} className="rx-kyc__form">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="key" value={bookingKey} />
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}

      <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.from}
        </legend>
        <input
          name="sender_name"
          className="rx-input"
          dir="auto"
          aria-label={t.yourName}
          placeholder={t.yourName}
          defaultValue={defaultName}
          required
          maxLength={120}
          autoComplete="name"
        />
        <input
          name="sender_phone"
          className="rx-input rx-ltr"
          dir="ltr"
          inputMode="tel"
          aria-label={t.phone}
          placeholder={t.phone}
          required
          maxLength={16}
          autoComplete="tel"
        />
        <textarea
          name="pickup_address"
          className="rx-input"
          dir="auto"
          aria-label={t.pickupAddress}
          placeholder={t.pickupAddress}
          required
          minLength={10}
          maxLength={500}
          rows={2}
          autoComplete="street-address"
        />
        <select
          name="pickup_city"
          className="rx-input"
          aria-label={t.pickupCity}
          required
          value={f.from}
          onChange={set("from")}
        >
          {cityOptions}
        </select>
      </fieldset>

      <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.to}
        </legend>
        <input
          name="receiver_name"
          className="rx-input"
          dir="auto"
          aria-label={t.receiverName}
          placeholder={t.receiverName}
          required
          maxLength={120}
        />
        <input
          name="receiver_phone"
          className="rx-input rx-ltr"
          dir="ltr"
          inputMode="tel"
          aria-label={t.receiverPhone}
          placeholder={t.receiverPhone}
          required
          maxLength={16}
        />
        <textarea
          name="receiver_address"
          className="rx-input"
          dir="auto"
          aria-label={t.receiverAddress}
          placeholder={t.receiverAddress}
          required
          minLength={10}
          maxLength={500}
          rows={2}
        />
        <select
          name="receiver_city"
          className="rx-input"
          aria-label={t.receiverCity}
          required
          value={f.to}
          onChange={set("to")}
        >
          {cityOptions}
        </select>
        <input
          name="receiver_email"
          type="email"
          className="rx-input rx-ltr"
          dir="ltr"
          aria-label={t.receiverEmail}
          placeholder={t.receiverEmail}
          maxLength={254}
        />
      </fieldset>

      <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.parcel}
        </legend>
        <input
          name="weight"
          className="rx-input rx-ltr"
          dir="ltr"
          inputMode="decimal"
          aria-label={t.weight}
          placeholder={t.weight}
          required
          value={f.weight}
          onChange={set("weight")}
        />
      </fieldset>

      <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="rx-field__label" style={{ fontWeight: 700 }}>
          {t.when}
        </legend>
        <select
          name="date"
          className="rx-input"
          aria-label={t.date}
          required
          defaultValue={dates[0]}
        >
          {dates.map((d) => (
            <option key={d} value={d}>
              {dayLabel(d)}
            </option>
          ))}
        </select>
        <div className="rx-plist__slots" role="radiogroup" aria-label={t.slot}>
          {SLOTS.map((s, i) => (
            <label key={s} className="rx-plist__slot">
              <input type="radio" name="slot" value={s} defaultChecked={i === 0} /> {t.slots[s]}
            </label>
          ))}
        </div>
        <input
          name="note"
          className="rx-input"
          dir="auto"
          aria-label={t.note}
          placeholder={t.note}
          maxLength={200}
        />
      </fieldset>

      <div
        className="rx-card"
        style={{ background: "var(--rx-surface-muted)", boxShadow: "none" }}
        aria-live="polite"
      >
        <strong>{t.price}</strong>
        <p
          style={{
            margin: "8px 0 0",
            fontSize: quote ? "1.5rem" : undefined,
            fontWeight: quote ? 800 : undefined,
          }}
          className={quote ? "rx-ltr" : "rx-field__hint"}
        >
          {quote ? rs(quote.totalMinor) : t.priceWait}
        </p>
        <p className="rx-field__hint">{t.payNote}</p>
      </div>

      <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
        {pending ? t.working : t.submit}
      </button>
    </form>
  );
}
