"use client";

import { useState, useTransition } from "react";
import {
  cancelOffer,
  handOver,
  type OfferResult,
  postOffer,
  receive,
} from "../../app/hub/route-offers/actions";
import { type HubOffer, OFFER_TEXT } from "../../lib/carrier/route-offers";

const FIELD = { minHeight: 48 } as const;

function BagForm({
  label,
  hint,
  button,
  onSubmit,
  pending,
}: {
  readonly label: string;
  readonly hint: string;
  readonly button: string;
  readonly onSubmit: (text: string) => void;
  readonly pending: boolean;
}) {
  const [text, setText] = useState("");
  return (
    <div className="rx-field" style={{ marginTop: 12 }}>
      <label className="rx-field__label">
        {label}
        <textarea
          className="rx-input rx-ltr"
          dir="ltr"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoCapitalize="characters"
          spellCheck={false}
          style={{ display: "block", width: "100%", marginTop: 6 }}
        />
      </label>
      <p className="rx-field__hint">{hint}</p>
      <button
        type="button"
        className="rx-btn rx-btn--primary"
        style={FIELD}
        disabled={pending}
        onClick={() => onSubmit(text)}
      >
        {button}
      </button>
    </div>
  );
}

export function RouteOfferDesk({
  lang,
  node,
  today,
  destinations,
  offers,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly today: string;
  readonly destinations: readonly { id: string; label: string }[];
  readonly offers: readonly HubOffer[];
}) {
  const t = OFFER_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [dest, setDest] = useState(destinations[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [kg, setKg] = useState("10");
  const [bagText, setBagText] = useState("");

  const show = (r: OfferResult, okText: string, problemText?: string) => {
    if (!r.ok) return setMsg({ tone: "bad", text: t.errors[r.error] });
    if (r.problem) {
      const parts = [
        r.missing?.length ? `${t.missing}: ${r.missing.join(", ")}` : "",
        r.extra?.length ? `${t.extra}: ${r.extra.join(", ")}` : "",
      ].filter(Boolean);
      return setMsg({
        tone: "bad",
        text: `${problemText ?? t.errors.failed} — ${parts.join(" · ")}`,
      });
    }
    setMsg({ tone: "ok", text: okText });
  };

  const outgoing = offers.filter((o) => o.outgoing);
  const incoming = offers.filter((o) => !o.outgoing);

  const head = (o: HubOffer) => (
    <p style={{ margin: 0 }}>
      <strong className="rx-ltr" style={{ whiteSpace: "nowrap" }}>
        {o.code}
      </strong>{" "}
      ·{" "}
      <span className="rx-ltr" style={{ display: "inline-block", whiteSpace: "nowrap" }}>
        {o.origin_code} → {o.destination_code}
      </span>{" "}
      ·{" "}
      <span className="rx-ltr" style={{ whiteSpace: "nowrap" }}>
        {o.travel_date}
      </span>{" "}
      · {t.status[o.status] ?? o.status}
      <br />
      {(o.bags ?? []).length} {lang === "ur" ? "بیگ" : "bags"}:{" "}
      <span className="rx-ltr">{(o.bags ?? []).join(", ")}</span> ·{" "}
      <span className="rx-ltr">{o.max_weight_kg} kg</span>
      <br />
      {o.carrier_name ? (
        <>
          {t.carrier}: {o.carrier_name}{" "}
          {o.carrier_phone ? (
            <a className="rx-ltr" href={`tel:${o.carrier_phone}`}>
              {o.carrier_phone}
            </a>
          ) : null}
        </>
      ) : o.status === "OPEN" ? (
        t.waiting
      ) : null}
    </p>
  );

  return (
    <div className="rx-crates">
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}

      <section className="rx-card rx-crates__box">
        <h2>{t.newOffer}</h2>
        <div className="rx-field">
          <label className="rx-field__label">
            {t.to}
            <select
              className="rx-input rx-select"
              style={{ ...FIELD, display: "block", width: "100%", marginTop: 6 }}
              value={dest}
              onChange={(e) => setDest(e.target.value)}
            >
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="rx-field" style={{ marginTop: 12 }}>
          <label className="rx-field__label">
            {t.date}
            <input
              type="date"
              className="rx-input rx-ltr"
              dir="ltr"
              style={{ ...FIELD, display: "block", width: "100%", marginTop: 6 }}
              value={date}
              min={today}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>
        <div className="rx-field" style={{ marginTop: 12 }}>
          <label className="rx-field__label">
            {t.maxKg}
            <input
              type="number"
              inputMode="decimal"
              min={0.1}
              max={25}
              step={0.5}
              className="rx-input rx-ltr"
              dir="ltr"
              style={{ ...FIELD, display: "block", width: "100%", marginTop: 6 }}
              value={kg}
              onChange={(e) => setKg(e.target.value)}
            />
          </label>
        </div>
        <div className="rx-field" style={{ marginTop: 12 }}>
          <label className="rx-field__label">
            {t.bags}
            <textarea
              className="rx-input rx-ltr"
              dir="ltr"
              rows={4}
              value={bagText}
              onChange={(e) => setBagText(e.target.value)}
              autoCapitalize="characters"
              spellCheck={false}
              style={{ display: "block", width: "100%", marginTop: 6 }}
            />
          </label>
          <p className="rx-field__hint">{t.bagsHint}</p>
        </div>
        <button
          type="button"
          className="rx-btn rx-btn--primary"
          style={FIELD}
          disabled={pending || !dest}
          onClick={() =>
            start(async () => {
              const r = await postOffer(node, dest, date, kg, bagText);
              show(r, t.posted);
              if (r.ok) setBagText("");
            })
          }
        >
          {t.post}
        </button>
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.outgoing}</h2>
        {outgoing.length === 0 ? <p className="rx-muted">{t.none}</p> : null}
        {outgoing.map((o) => (
          <div
            key={o.id}
            style={{ borderTop: "1px solid var(--rx-line)", paddingTop: 12, marginTop: 12 }}
          >
            {head(o)}
            {o.status === "ACCEPTED" ? (
              <BagForm
                label={t.handover}
                hint={t.handoverHint}
                button={t.handover}
                pending={pending}
                onSubmit={(text) =>
                  start(async () => show(await handOver(o.id, text), t.handedOver, t.errors.status))
                }
              />
            ) : null}
            {o.status === "OPEN" || o.status === "ACCEPTED" ? (
              <button
                type="button"
                className="rx-btn rx-btn--secondary"
                style={{ ...FIELD, marginTop: 12 }}
                disabled={pending}
                onClick={() => start(async () => show(await cancelOffer(o.id), t.cancelled))}
              >
                {t.cancel}
              </button>
            ) : null}
          </div>
        ))}
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.incoming}</h2>
        {incoming.length === 0 ? <p className="rx-muted">{t.none}</p> : null}
        {incoming.map((o) => (
          <div
            key={o.id}
            style={{ borderTop: "1px solid var(--rx-line)", paddingTop: 12, marginTop: 12 }}
          >
            {head(o)}
            {o.status === "HANDED_OVER" ? (
              <BagForm
                label={t.receive}
                hint={t.receiveHint}
                button={t.receive}
                pending={pending}
                onSubmit={(text) =>
                  start(async () => show(await receive(o.id, text), t.received, t.receivedProblem))
                }
              />
            ) : null}
          </div>
        ))}
      </section>
    </div>
  );
}
