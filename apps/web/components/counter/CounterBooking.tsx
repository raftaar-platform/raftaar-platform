"use client";

import { useActionState, useEffect, useState } from "react";
import { type CounterState, counterBook } from "../../app/counter/actions";
import { previewPrice } from "../../app/seller/book/actions";
import type { QuoteView } from "../../lib/booking/booking";
import { WALLET_PROVIDERS } from "../../lib/counter/counter-booking";
import { COUNTER_BOOKING_TEXT } from "../../lib/counter/counter-booking-text";
import { Banner } from "../ui/Feedback";
import { useSavedBuyer } from "../booking/useSavedBuyer";

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;

export function CounterBooking({
  lang,
  node,
  nodeCity,
  cities,
  bookingKey,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly nodeCity: string | null;
  readonly cities: readonly { id: string; name: string }[];
  readonly bookingKey: string;
}) {
  const t = COUNTER_BOOKING_TEXT[lang];
  const [state, action, pending] = useActionState<CounterState, FormData>(counterBook, {
    error: null,
  });
  const [f, setF] = useState({ city: "", weight: "", declared: "" });
  const [method, setMethod] = useState<"cash" | "wallet">("cash");
  const [fromScale, setFromScale] = useState(false);
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const saved = useSavedBuyer({ node, onCity: (city) => setF((x) => ({ ...x, city })) });

  // Stable weight from the scale panel fills the weight box.
  useEffect(() => {
    const on = (e: Event) => {
      const g = Number((e as CustomEvent<number>).detail);
      if (Number.isFinite(g) && g > 0) {
        setF((x) => ({ ...x, weight: String(g / 1000) }));
        setFromScale(true);
      }
    };
    window.addEventListener("rx-scale", on);
    return () => window.removeEventListener("rx-scale", on);
  }, []);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      previewPrice({
        city: f.city,
        pickupCity: nodeCity,
        weightKg: f.weight,
        cod: "",
        declared: f.declared,
      })
        .then((q) => live && setQuote(q))
        .catch(() => live && setQuote(null));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [f, nodeCity]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    if (k === "weight") setFromScale(false);
  };

  return (
    <section className="rx-card" aria-labelledby="walkin-h" style={{ marginTop: 16 }}>
      <h2 id="walkin-h" className="rx-h3" style={{ marginTop: 0 }}>
        {t.title}
      </h2>
      <p className="rx-field__hint">{t.hint}</p>
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}
      <form action={action} className="rx-kyc__form">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="node" value={node} />
        <input type="hidden" name="key" value={bookingKey} />

        <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="rx-field__label" style={{ fontWeight: 700 }}>
            {t.sender}
          </legend>
          <input
            name="sender_name"
            className="rx-input"
            dir="auto"
            placeholder={t.senderName}
            aria-label={t.senderName}
            required
            maxLength={120}
          />
          <input
            name="sender_phone"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="tel"
            placeholder="03001234567"
            aria-label={t.senderPhone}
            required
          />
        </fieldset>

        <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="rx-field__label" style={{ fontWeight: 700 }}>
            {t.receiver}
          </legend>
          <input
            name="phone"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="tel"
            placeholder="03001234567"
            aria-label={t.phone}
            required
            onChange={saved.onPhone}
          />
          {saved.filled ? (
            <p className="rx-field__hint" aria-live="polite">
              {t.savedBuyer}
            </p>
          ) : null}
          <input
            name="name"
            className="rx-input"
            dir="auto"
            placeholder={t.name}
            aria-label={t.name}
            required
            maxLength={120}
          />
          <input
            name="email"
            type="email"
            className="rx-input rx-ltr"
            dir="ltr"
            placeholder={t.email}
            aria-label={t.email}
          />
          <textarea
            name="address"
            className="rx-input"
            dir="auto"
            rows={2}
            placeholder={t.address}
            aria-label={t.address}
            required
            maxLength={500}
          />
          <select
            name="city"
            className="rx-input"
            value={f.city}
            onChange={set("city")}
            aria-label={t.city}
            required
          >
            <option value="">{t.choose}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </fieldset>

        <label className="rx-field">
          <span className="rx-field__label">{t.weight}</span>
          <input
            name="weight"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="decimal"
            value={f.weight}
            onChange={set("weight")}
            required
          />
          {fromScale ? <span className="rx-field__hint">{t.fromScale}</span> : null}
        </label>
        <label className="rx-field">
          <span className="rx-field__label">{t.declared}</span>
          <input
            name="declared"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="numeric"
            value={f.declared}
            onChange={set("declared")}
          />
        </label>

        <fieldset className="rx-kyc__form" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="rx-field__label" style={{ fontWeight: 700 }}>
            {t.payment}
          </legend>
          <div className="rx-plist__slots" role="radiogroup" aria-label={t.payment}>
            <label className="rx-plist__slot">
              <input
                type="radio"
                name="method"
                value="cash"
                checked={method === "cash"}
                onChange={() => setMethod("cash")}
              />{" "}
              {t.cash}
            </label>
            <label className="rx-plist__slot">
              <input
                type="radio"
                name="method"
                value="wallet"
                checked={method === "wallet"}
                onChange={() => setMethod("wallet")}
              />{" "}
              {t.wallet}
            </label>
          </div>
          {method === "wallet" ? (
            <>
              <select
                name="provider"
                className="rx-input"
                aria-label={t.provider}
                required
                defaultValue="jazzcash"
              >
                {WALLET_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p === "jazzcash" ? "JazzCash" : "Easypaisa"}
                  </option>
                ))}
              </select>
              <input
                name="ref"
                className="rx-input rx-ltr"
                dir="ltr"
                placeholder={t.ref}
                aria-label={t.ref}
                required
                maxLength={40}
              />
              <p className="rx-field__hint">{t.refHint}</p>
            </>
          ) : null}
        </fieldset>

        <div
          className="rx-card"
          style={{ background: "var(--rx-surface-muted)", boxShadow: "none" }}
          aria-live="polite"
        >
          <strong>{t.price}</strong>
          {quote ? (
            <dl className="rx-buyer__facts" style={{ margin: "8px 0 0" }}>
              <dt>{t.delivery}</dt>
              <dd className="rx-ltr">{rs(quote.totalMinor - quote.taxMinor)}</dd>
              <dt>{t.tax}</dt>
              <dd className="rx-ltr">{rs(quote.taxMinor)}</dd>
              <dt>{t.total}</dt>
              <dd className="rx-ltr" style={{ fontSize: "1.5rem", fontWeight: 800 }}>
                {rs(quote.totalMinor)}
              </dd>
            </dl>
          ) : (
            <p className="rx-field__hint">—</p>
          )}
          <p className="rx-field__hint" style={{ marginBottom: 0 }}>
            {t.noCod}
          </p>
        </div>

        <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
          {pending ? t.saving : t.submit}
        </button>
      </form>
    </section>
  );
}
