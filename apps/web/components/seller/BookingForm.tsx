"use client";

import { cityInAddress } from "@raftaar/domain";
import { AddressHint } from "../ui/AddressHint";
import { useSavedBuyer } from "../booking/useSavedBuyer";
import { useActionState, useEffect, useState } from "react";
import { bookParcel, type BookState, previewPrice } from "../../app/seller/book/actions";
import { type QuoteView, rupeesToMinor } from "../../lib/booking/booking";
import { BOOKING_TEXT, type BookingLang } from "../../lib/booking/booking-text";
import type { LastParcelDefaults } from "../../lib/booking/last-parcel";
import { rs } from "../../lib/shared/format";

interface Props {
  readonly lang: BookingLang;
  readonly cities: readonly { readonly id: string; readonly name: string }[];
  readonly pickupCity: string | null;
  readonly codLimitMinor: number;
  readonly bookingKey: string;
  /** T-549: weight and declared value from the seller's last parcel. */
  readonly last?: LastParcelDefaults | null;
}

/**
 * Booking form (T-054). Plain HTML checks catch typos at once; the price is asked from the
 * server as the seller types (debounced); the database checks everything again on booking.
 */
export function BookingForm({
  lang,
  cities,
  pickupCity,
  codLimitMinor,
  bookingKey,
  last = null,
}: Props) {
  const t = BOOKING_TEXT[lang];
  const [state, action, pending] = useActionState<BookState, FormData>(bookParcel, { error: null });
  const [f, setF] = useState({
    city: "",
    weight: last?.weightKg ?? "",
    cod: "",
    declared: last?.declared ?? "",
  });
  const [addr, setAddr] = useState("");
  const [cityTouched, setCityTouched] = useState(false);
  const [cityGuessed, setCityGuessed] = useState(false);
  // T-549: pick the city from the address while the seller has not chosen one themselves.
  const onAddressText = (text: string) => {
    setAddr(text);
    if (cityTouched) return;
    const guess = cityInAddress(text, cities);
    if (guess) {
      setF((p) => (p.city && !cityGuessed ? p : { ...p, city: guess }));
      setCityGuessed(true);
    }
  };
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const saved = useSavedBuyer({
    onCity: (city) => setF((p) => ({ ...p, city })),
    onAddress: onAddressText,
  });
  const limit = rs(codLimitMinor);
  const codMinor = rupeesToMinor(f.cod);
  const overLimit = codMinor !== null && codMinor > codLimitMinor;

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      previewPrice({
        city: f.city,
        pickupCity,
        weightKg: f.weight,
        cod: f.cod,
        declared: f.declared,
      })
        .then((q) => live && setQuote(q))
        .catch(() => live && setQuote(null));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [f, pickupCity]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((p) => ({ ...p, [k]: e.target.value }));
  const err = state.error;
  const errText =
    err === "cod_limit"
      ? t.errors.cod_limit(rs(state.limitMinor ?? codLimitMinor))
      : err
        ? t.errors[err]
        : null;

  return (
    <form action={action} className="rx-book" noValidate={false}>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="key" value={bookingKey} />

      <fieldset className="rx-card rx-book__group">
        <legend className="rx-book__legend">{t.receiver}</legend>
        <label className="rx-field" htmlFor="phone">
          <span className="rx-field__label">{t.phone}</span>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            className="rx-input rx-ltr"
            required
            pattern="^(\+92|0092|0)?3[0-9]{2}[\s-]?[0-9]{7}$"
            placeholder="03001234567"
            aria-describedby="phone-hint"
            onChange={saved.onPhone}
          />
          <span id="phone-hint" className="rx-field__hint" aria-live="polite">
            {saved.filled ? t.savedBuyer : t.phoneHint}
          </span>
        </label>
        <label className="rx-field" htmlFor="name">
          <span className="rx-field__label">{t.name}</span>
          <input
            id="name"
            name="name"
            className="rx-input"
            required
            minLength={2}
            maxLength={120}
            autoComplete="off"
          />
        </label>
        <label className="rx-field" htmlFor="address">
          <span className="rx-field__label">{t.address}</span>
          <textarea
            id="address"
            name="address"
            className="rx-input"
            rows={2}
            required
            minLength={5}
            maxLength={500}
            aria-describedby="address-hint"
            onChange={(e) => onAddressText(e.target.value)}
          />
          <span id="address-hint" className="rx-field__hint">
            {t.addressHint}
          </span>
          <AddressHint value={addr} lang={lang} />
        </label>
        <label className="rx-field" htmlFor="city">
          <span className="rx-field__label">{t.city}</span>
          <select
            id="city"
            name="city"
            className="rx-input rx-select"
            required
            value={f.city}
            onChange={(e) => {
              setCityTouched(true);
              setCityGuessed(false);
              set("city")(e);
            }}
            aria-describedby={cityGuessed ? "city-hint" : undefined}
          >
            <option value="">{t.chooseCity}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {cityGuessed ? (
            <span id="city-hint" className="rx-field__hint" role="status">
              {t.cityFromAddress}
            </span>
          ) : null}
        </label>
      </fieldset>

      <fieldset className="rx-card rx-book__group">
        <legend className="rx-book__legend">{t.parcel}</legend>
        <div className="rx-book__row">
          <label className="rx-field" htmlFor="weight">
            <span className="rx-field__label">{t.weight}</span>
            <input
              id="weight"
              name="weight"
              inputMode="decimal"
              className="rx-input rx-ltr"
              required
              pattern="^\d{1,3}([.,]\d{1,3})?$"
              value={f.weight}
              onChange={set("weight")}
              aria-describedby="weight-hint"
            />
            <span id="weight-hint" className="rx-field__hint">
              {last && f.weight === last.weightKg ? t.fromLastParcel : t.weightHint}
            </span>
          </label>
          <label className="rx-field" htmlFor="cod">
            <span className="rx-field__label">{t.cod}</span>
            <input
              id="cod"
              name="cod"
              inputMode="numeric"
              className="rx-input rx-ltr"
              pattern="^[0-9,]{0,10}$"
              value={f.cod}
              onChange={set("cod")}
              aria-invalid={overLimit ? true : undefined}
              aria-describedby="cod-hint"
            />
            {overLimit ? (
              <span id="cod-hint" className="rx-field__error" role="alert">
                {t.errors.cod_limit(limit)}
              </span>
            ) : (
              <span id="cod-hint" className="rx-field__hint">
                {t.codHint(limit)}
              </span>
            )}
          </label>
        </div>
        <label className="rx-field" htmlFor="declared">
          <span className="rx-field__label">{t.declared}</span>
          <input
            id="declared"
            name="declared"
            inputMode="numeric"
            className="rx-input rx-ltr"
            pattern="^[0-9,]{0,10}$"
            value={f.declared}
            onChange={set("declared")}
            aria-describedby="declared-hint"
          />
          <span id="declared-hint" className="rx-field__hint">
            {last?.declared && f.declared === last.declared ? t.fromLastParcel : t.declaredHint}
          </span>
        </label>
      </fieldset>

      <section className="rx-card rx-book__price" aria-live="polite">
        <h2 className="rx-book__legend">{t.price}</h2>
        {quote ? (
          <dl className="rx-book__lines">
            <dt>{t.delivery}</dt>
            <dd className="rx-ltr">{rs(quote.deliveryMinor)}</dd>
            {quote.codFeeMinor > 0 ? (
              <>
                <dt>{t.codFee}</dt>
                <dd className="rx-ltr">{rs(quote.codFeeMinor)}</dd>
              </>
            ) : null}
            {quote.insuranceMinor > 0 ? (
              <>
                <dt>{t.insurance}</dt>
                <dd className="rx-ltr">{rs(quote.insuranceMinor)}</dd>
              </>
            ) : null}
            <dt>{t.tax}</dt>
            <dd className="rx-ltr">{rs(quote.taxMinor)}</dd>
            <dt className="rx-book__total">{t.total}</dt>
            <dd className="rx-book__total rx-ltr">{rs(quote.totalMinor)}</dd>
          </dl>
        ) : (
          <p className="rx-field__hint">{t.pricePending}</p>
        )}
        {errText ? (
          <p role="alert" className="rx-book__error">
            {errText}
          </p>
        ) : null}
        <button
          type="submit"
          className="rx-btn rx-btn--primary rx-btn--lg rx-btn--block"
          disabled={pending}
        >
          {pending ? t.booking : t.book}
        </button>
      </section>
    </form>
  );
}
