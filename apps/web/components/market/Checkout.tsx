"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cartItemsMinor, setQty, type CartLine } from "@raftaar/domain";
import { AddressHint } from "../ui/AddressHint";
import { Banner } from "../ui/Feedback";
import { CART_TEXT, type CheckoutError } from "../../lib/market/cart-text";
import { loadCart, newCheckoutKey, saveCart } from "../../lib/market/cart-store";
import type { Lang, MarketCityLite } from "./checkout-types";
import { placeOrder, quoteCart, type QuoteResult } from "../../app/market/cart/actions";
import { rs } from "../../lib/shared/format";

/** T-562: cart and cash-on-delivery checkout, one shop per order. */
export function Checkout({
  lang,
  cities,
  initialCity,
  browseHref,
}: {
  readonly lang: Lang;
  readonly cities: readonly MarketCityLite[];
  readonly initialCity: string;
  readonly browseHref: string;
}) {
  const t = CART_TEXT[lang];
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [city, setCity] = useState(initialCity);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<CheckoutError | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; awb: string; cod: number } | null>(null);
  const key = useRef<string>("");

  useEffect(() => {
    setLines(loadCart());
    setLoaded(true);
    key.current = newCheckoutKey();
  }, []);

  useEffect(() => {
    if (!loaded || lines.length === 0 || !city) {
      setQuote(null);
      return;
    }
    let live = true;
    setQuote(null);
    quoteCart(
      lines.map((l) => ({ listing: l.listing, qty: l.qty })),
      city,
    ).then((q) => {
      if (live) setQuote(q);
    });
    return () => {
      live = false;
    };
  }, [lines, city, loaded]);

  const change = (listing: string, qty: number) => {
    const next = setQty(lines, listing, qty);
    setLines(next);
    saveCart(next);
    setError(null);
    key.current = newCheckoutKey();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await placeOrder({
      lines: lines.map((l) => ({ listing: l.listing, qty: l.qty })),
      city,
      name,
      phone,
      address,
      key: key.current,
    });
    setBusy(false);
    if (r.ok) {
      saveCart([]);
      setLines([]);
      setDone({ ref: r.ref, awb: r.awb, cod: r.cod_minor });
    } else {
      setError(r.error);
      // A refused order changed nothing; the next try is a new attempt.
      key.current = newCheckoutKey();
    }
  };

  if (done) {
    return (
      <section className="rx-mkt-done" aria-live="polite">
        <h2 className="rx-h3">{t.done}</h2>
        <p>{t.doneLead(done.ref)}</p>
        <p className="rx-mkt-done__ref rx-ltr">{done.ref}</p>
        <p>
          {t.payOnDelivery}: <strong className="rx-ltr">{rs(done.cod)}</strong>
        </p>
        <p className="rx-muted">{t.keepRef}</p>
        <p>
          <Link
            className="rx-btn rx-btn--primary"
            href={`/track?awb=${done.awb}${lang === "en" ? "&lang=en" : ""}`}
          >
            {t.track}
          </Link>
        </p>
      </section>
    );
  }

  if (!loaded) return null;

  if (lines.length === 0) {
    return (
      <div className="rx-mkt-empty">
        <p>{t.empty}</p>
        <Link className="rx-btn rx-btn--primary" href={browseHref}>
          {t.browse}
        </Link>
      </div>
    );
  }

  const items = cartItemsMinor(lines);
  return (
    <form onSubmit={submit} className="rx-mkt-checkout" noValidate>
      <ul className="rx-mkt-lines">
        {lines.map((l) => (
          <li key={l.listing} className="rx-mkt-line">
            <span className="rx-mkt-line__title" dir="auto">
              {l.title}
            </span>
            <span className="rx-mkt-line__price rx-ltr">{rs(l.priceMinor * l.qty)}</span>
            <span className="rx-mkt-qty" role="group" aria-label={`${t.qty}: ${l.title}`}>
              <button
                type="button"
                className="rx-btn rx-btn--secondary"
                aria-label={t.less}
                onClick={() => change(l.listing, l.qty - 1)}
              >
                −
              </button>
              <output className="rx-ltr">{l.qty}</output>
              <button
                type="button"
                className="rx-btn rx-btn--secondary"
                aria-label={t.more}
                onClick={() => change(l.listing, l.qty + 1)}
              >
                +
              </button>
            </span>
            <button
              type="button"
              className="rx-btn rx-btn--secondary rx-mkt-line__remove"
              onClick={() => change(l.listing, 0)}
            >
              {t.remove}
            </button>
          </li>
        ))}
      </ul>

      <label className="rx-field" htmlFor="mkt-city">
        <span className="rx-field__label">{t.city}</span>
        <select
          id="mkt-city"
          className="rx-input"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          required
        >
          <option value="">{t.pickCity}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <dl className="rx-mkt-sum">
        <div>
          <dt>{t.items}</dt>
          <dd className="rx-ltr">{rs(quote?.ok ? quote.items_minor : items)}</dd>
        </div>
        <div>
          <dt>{t.deliveryFee}</dt>
          {quote?.ok ? (
            <dd className="rx-ltr">{rs(quote.delivery_fee_minor)}</dd>
          ) : (
            <dd>{city && !quote ? <small>{t.quoteWait}</small> : "—"}</dd>
          )}
        </div>
        <div className="rx-mkt-sum__total">
          <dt>{t.payOnDelivery}</dt>
          <dd className="rx-ltr">{quote?.ok ? rs(quote.cod_minor) : "—"}</dd>
        </div>
      </dl>
      {quote && !quote.ok ? <Banner tone="warning">{t.errors[quote.error]}</Banner> : null}

      <div className="rx-mkt-details">
        <h2 className="rx-h3">{t.details}</h2>
        <label className="rx-field" htmlFor="mkt-phone">
          <span className="rx-field__label">{t.phone}</span>
          <input
            id="mkt-phone"
            className="rx-input rx-ltr"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <span className="rx-field__hint">{t.phoneHint}</span>
        </label>
        <label className="rx-field" htmlFor="mkt-name">
          <span className="rx-field__label">{t.name}</span>
          <input
            id="mkt-name"
            className="rx-input"
            autoComplete="name"
            dir="auto"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label className="rx-field" htmlFor="mkt-address">
          <span className="rx-field__label">{t.address}</span>
          <textarea
            id="mkt-address"
            className="rx-input"
            rows={3}
            autoComplete="street-address"
            dir="auto"
            value={address}
            maxLength={300}
            onChange={(e) => setAddress(e.target.value)}
            required
          />
          <span className="rx-field__hint">{t.addressHint}</span>
          <AddressHint value={address} lang={lang} />
        </label>
      </div>

      {error ? <Banner tone="warning">{t.errors[error]}</Banner> : null}
      <button
        type="submit"
        className="rx-btn rx-btn--primary rx-btn--lg rx-mkt-checkout__go"
        disabled={busy || !quote?.ok}
      >
        {busy ? t.placing : t.place}
      </button>
    </form>
  );
}
