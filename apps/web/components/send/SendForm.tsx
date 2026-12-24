"use client";

import { AddressHint } from "../ui/AddressHint";
import { creditToUse } from "@raftaar/domain";
import { type ReactNode, useActionState, useEffect, useState } from "react";
import { bookHomePickup, previewHomePickup, type SendState } from "../../app/send/actions";
import type { QuoteView } from "../../lib/booking/booking";
import { SLOTS } from "../../lib/public/customer-pickup";
import { SEND_TEXT } from "../../lib/public/customer-pickup-text";
import { rs } from "../../lib/shared/format";
import { Banner } from "../ui/Feedback";

/** A visible label above every control (accessibility checklist: placeholder is not a label). */
function L({ text, children }: { readonly text: string; readonly children: ReactNode }) {
  return (
    <label className="rx-bk__field">
      <span className="rx-bk__label">{text}</span>
      {children}
    </label>
  );
}

const WEIGHTS = ["0.5", "1", "2", "5"] as const;

/** Customer home-pickup form (T-122). One booking key per page load makes a double tap safe. */
export function SendForm({
  lang,
  cities,
  dates,
  bookingKey,
  defaultName,
  creditMinor = 0,
}: {
  readonly lang: "en" | "ur";
  readonly cities: readonly { id: string; name: string }[];
  readonly dates: readonly string[];
  readonly bookingKey: string;
  readonly defaultName: string;
  /** T-074: referral credit the customer holds; up to Rs 50 comes off this booking. */
  readonly creditMinor?: number;
}) {
  const t = SEND_TEXT[lang];
  const [state, action, pending] = useActionState<SendState, FormData>(bookHomePickup, {
    error: null,
  });
  const [f, setF] = useState({ from: "", to: "", weight: "" });
  const [addr, setAddr] = useState("");
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const use = quote ? creditToUse(creditMinor, quote.totalMinor) : null;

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
    <form action={action} className="rx-bk">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="key" value={bookingKey} />
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}

      <fieldset className="rx-bk__step">
        <legend className="rx-bk__legend">
          <span className="rx-bk__num" aria-hidden="true">
            1
          </span>
          {t.from}
        </legend>
        <L text={t.yourName}>
          <input
            name="sender_name"
            className="rx-input"
            dir="auto"
            defaultValue={defaultName}
            required
            maxLength={120}
            autoComplete="name"
          />
        </L>
        <L text={t.phone}>
          <input
            name="sender_phone"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="tel"
            required
            maxLength={16}
            autoComplete="tel"
          />
        </L>
        <L text={t.pickupAddress}>
          <textarea
            name="pickup_address"
            className="rx-input"
            dir="auto"
            required
            minLength={10}
            maxLength={500}
            rows={2}
            autoComplete="street-address"
          />
        </L>
        <L text={t.pickupCity}>
          <select
            name="pickup_city"
            className="rx-input"
            required
            value={f.from}
            onChange={set("from")}
          >
            {cityOptions}
          </select>
        </L>
      </fieldset>

      <fieldset className="rx-bk__step">
        <legend className="rx-bk__legend">
          <span className="rx-bk__num" aria-hidden="true">
            2
          </span>
          {t.to}
        </legend>
        <L text={t.receiverName}>
          <input name="receiver_name" className="rx-input" dir="auto" required maxLength={120} />
        </L>
        <L text={t.receiverPhone}>
          <input
            name="receiver_phone"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="tel"
            required
            maxLength={16}
          />
        </L>
        <L text={t.receiverAddress}>
          <textarea
            name="receiver_address"
            className="rx-input"
            dir="auto"
            required
            minLength={10}
            maxLength={500}
            rows={2}
            onChange={(e) => setAddr(e.target.value)}
          />
          <AddressHint value={addr} lang={lang} />
        </L>
        <L text={t.receiverCity}>
          <select
            name="receiver_city"
            className="rx-input"
            required
            value={f.to}
            onChange={set("to")}
          >
            {cityOptions}
          </select>
        </L>
        <L text={t.receiverEmail}>
          <input
            name="receiver_email"
            type="email"
            className="rx-input rx-ltr"
            dir="ltr"
            maxLength={254}
          />
        </L>
      </fieldset>

      <fieldset className="rx-bk__step">
        <legend className="rx-bk__legend">
          <span className="rx-bk__num" aria-hidden="true">
            3
          </span>
          {t.parcel}
        </legend>
        <L text={t.weight}>
          <input
            name="weight"
            className="rx-input rx-ltr"
            dir="ltr"
            inputMode="decimal"
            required
            value={f.weight}
            onChange={set("weight")}
          />
        </L>
        <div className="rx-bk__chips" role="group" aria-label={t.weight}>
          {WEIGHTS.map((w) => (
            <button
              key={w}
              type="button"
              className={`rx-bk__chip${f.weight === w ? " is-on" : ""}`}
              aria-pressed={f.weight === w}
              onClick={() => setF((x) => ({ ...x, weight: w }))}
            >
              <span className="rx-ltr">{w} kg</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="rx-bk__step">
        <legend className="rx-bk__legend">
          <span className="rx-bk__num" aria-hidden="true">
            4
          </span>
          {t.when}
        </legend>
        <L text={t.date}>
          <select name="date" className="rx-input" required defaultValue={dates[0]}>
            {dates.map((d) => (
              <option key={d} value={d}>
                {dayLabel(d)}
              </option>
            ))}
          </select>
        </L>
        <div className="rx-plist__slots" role="radiogroup" aria-label={t.slot}>
          {SLOTS.map((s, i) => (
            <label key={s} className="rx-plist__slot">
              <input type="radio" name="slot" value={s} defaultChecked={i === 0} /> {t.slots[s]}
            </label>
          ))}
        </div>
        <L text={t.note}>
          <input name="note" className="rx-input" dir="auto" maxLength={200} />
        </L>
      </fieldset>

      <div className="rx-bk__bar" aria-live="polite">
        <div className="rx-bk__price">
          <span className="rx-bk__label">{t.price}</span>
          <strong className={quote ? "rx-ltr rx-bk__amount" : "rx-field__hint"}>
            {use ? rs(use.payMinor) : t.priceWait}
          </strong>
          {use && use.creditMinor > 0 ? (
            <span className="rx-field__hint">
              {lang === "ur"
                ? `ریفرل کریڈٹ ${rs(use.creditMinor)} کم ہو گیا`
                : `${rs(use.creditMinor)} referral credit taken off`}
            </span>
          ) : null}
        </div>
        <button type="submit" className="rx-btn rx-btn--primary rx-bk__go" disabled={pending}>
          {pending ? t.working : t.submit}
        </button>
      </div>
      <p className="rx-field__hint">{t.payNote}</p>
    </form>
  );
}
