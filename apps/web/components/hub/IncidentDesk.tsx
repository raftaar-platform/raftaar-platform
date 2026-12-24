"use client";

import { useState, useTransition } from "react";
import { resolveIncident } from "../../app/hub/incidents/actions";
import type { HubPhoto } from "../../lib/hub/hub-photos";
import { type Incident, INCIDENT_TEXT, type OperatorRow } from "../../lib/hub/incidents";
import { HubPhotoAttach, HubPhotoStrip } from "./HubPhotoAttach";

export function IncidentDesk({
  lang,
  node,
  photos,
  open,
  closed,
  operators,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly photos: Readonly<Record<string, readonly HubPhoto[]>>;
  readonly open: readonly Incident[];
  readonly closed: readonly Incident[];
  readonly operators: readonly OperatorRow[];
}) {
  const t = INCIDENT_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const when = (s: string) => new Date(s).toLocaleString(lang === "ur" ? "ur-PK" : "en-PK");

  return (
    <div className="rx-crates">
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}
      <section className="rx-card rx-crates__box">
        <h2>{t.open}</h2>
        {open.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
        <ul className="rx-crates__list">
          {open.map((i) => (
            <li key={i.id} className="rx-crates__crate">
              <p className="rx-crates__head">
                <span className="rx-chip rx-chip--danger">{t.kinds[i.kind]}</span>
                <strong className="rx-ltr">{i.crate}</strong>
                {i.awb ? <span className="rx-ltr">{i.awb}</span> : null}
                <small>{when(i.createdAt)}</small>
              </p>
              <HubPhotoAttach
                lang={lang}
                node={node}
                subject="incident"
                refId={String(i.id)}
                photos={photos[String(i.id)] ?? []}
              />
              <form
                className="rx-crates__receive"
                onSubmit={(e) => {
                  e.preventDefault();
                  const note = String(new FormData(e.currentTarget).get("note") ?? "");
                  start(async () => {
                    const r = await resolveIncident(i.id, note);
                    setMsg(
                      r.ok ? { tone: "ok", text: t.ok } : { tone: "bad", text: t.errors[r.error] },
                    );
                  });
                }}
              >
                <label className="rx-field">
                  <span className="rx-field__label">{t.note}</span>
                  <textarea
                    className="rx-input"
                    name="note"
                    rows={2}
                    minLength={5}
                    maxLength={500}
                    required
                  />
                </label>
                <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                  {t.resolve}
                </button>
              </form>
            </li>
          ))}
        </ul>
        {open.length ? <p className="rx-field__hint">{t.managerOnly}</p> : null}
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.operators}</h2>
        <div className="rx-rate-table" role="region" aria-label={t.operators} tabIndex={0}>
          <table>
            <thead>
              <tr>
                {t.cols.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {operators.map((o) => (
                <tr key={o.name}>
                  <th scope="row">{o.name}</th>
                  <td>{o.trips}</td>
                  <td>{o.lateTrips}</td>
                  <td>{o.sealProblems}</td>
                  <td>{o.parcelsMissing}</td>
                  <td>
                    {o.score ?? "—"} <small>{t.bands[o.band]}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="rx-field__hint">{t.scoreHint}</p>
      </section>

      {closed.length ? (
        <section className="rx-card rx-crates__box">
          <h2>{t.closed}</h2>
          <ul className="rx-info-list">
            {closed.map((i) => (
              <li key={i.id}>
                {t.kinds[i.kind]} · <span className="rx-ltr rx-nowrap">{i.crate}</span>
                {i.awb ? (
                  <>
                    {" · "}
                    <span className="rx-ltr rx-nowrap">{i.awb}</span>
                  </>
                ) : null}{" "}
                · {i.note}
                <HubPhotoStrip lang={lang} photos={photos[String(i.id)] ?? []} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
