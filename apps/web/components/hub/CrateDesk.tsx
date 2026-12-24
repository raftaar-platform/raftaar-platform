"use client";

import { useState, useTransition } from "react";
import {
  addToCrate,
  type CrateResult,
  openCrate,
  receiveCrate,
  sealCrate,
} from "../../app/hub/crates/actions";
import { appendScan } from "../../lib/shared/camera-scan";
import { CRATE_TEXT, needsAttention, type ReceiveSummary } from "../../lib/hub/crates";
import { CameraScan } from "../ui/CameraScan";

export interface CrateRow {
  readonly id: string;
  readonly code: string;
  readonly status: string;
  readonly otherEnd: string;
  readonly parcels: number;
}

export function CrateDesk({
  lang,
  node,
  destinations,
  outgoing,
  incoming,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly destinations: readonly { id: string; label: string }[];
  readonly outgoing: readonly CrateRow[];
  readonly incoming: readonly CrateRow[];
}) {
  const t = CRATE_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [dest, setDest] = useState(destinations[0]?.id ?? "");
  const [summary, setSummary] = useState<ReceiveSummary | null>(null);

  const show = (r: CrateResult, okText: string) =>
    setMsg(r.ok ? { tone: "ok", text: okText } : { tone: "bad", text: t.errors[r.error] });

  return (
    <div className="rx-crates">
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}

      <section className="rx-card rx-crates__box">
        <h2>{t.outgoing}</h2>
        {destinations.length > 0 ? (
          <div className="rx-crates__row">
            <label className="rx-field">
              <span className="rx-field__label">{t.newCrate}</span>
              <select
                className="rx-input rx-select"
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
            <button
              type="button"
              className="rx-btn rx-btn--primary"
              disabled={pending || !dest}
              onClick={() => start(async () => show(await openCrate(node, dest), t.create))}
            >
              {t.create}
            </button>
          </div>
        ) : null}
        {outgoing.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
        <ul className="rx-crates__list">
          {outgoing.map((c) => (
            <li key={c.id} className="rx-crates__crate">
              <p className="rx-crates__head">
                <strong className="rx-ltr">{c.code}</strong> → {c.otherEnd} · {t.parcels(c.parcels)}
                {c.status !== "OPEN" ? (
                  <span className="rx-chip rx-chip--success">{t.waitingBus}</span>
                ) : null}
              </p>
              {c.status === "OPEN" ? (
                <>
                  <form
                    className="rx-crates__row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = e.currentTarget;
                      const awb = String(new FormData(f).get("awb") ?? "");
                      start(async () => {
                        const r = await addToCrate(c.id, awb);
                        show(r, t.added(r.ok ? (r.awb ?? awb) : awb));
                        if (r.ok) f.reset();
                      });
                    }}
                  >
                    <label className="rx-field">
                      <span className="rx-field__label">{t.scanInto(c.code)}</span>
                      <input
                        className="rx-input rx-ltr"
                        name="awb"
                        autoComplete="off"
                        inputMode="text"
                      />
                    </label>
                    <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                      {t.add}
                    </button>
                  </form>
                  <CameraScan
                    lang={lang}
                    onCode={(awb) =>
                      start(async () => {
                        const r = await addToCrate(c.id, awb);
                        show(r, t.added(awb));
                      })
                    }
                  />
                  <form
                    className="rx-crates__row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const seal = String(new FormData(e.currentTarget).get("seal") ?? "");
                      start(async () => show(await sealCrate(c.id, seal), t.sealed));
                    }}
                  >
                    <label className="rx-field">
                      <span className="rx-field__label">{t.seal}</span>
                      <input className="rx-input rx-ltr" name="seal" autoComplete="off" />
                    </label>
                    <button
                      type="submit"
                      className="rx-btn rx-btn--primary"
                      disabled={pending || c.parcels === 0}
                    >
                      {t.sealBtn}
                    </button>
                  </form>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.incoming}</h2>
        {incoming.length === 0 ? <p className="rx-field__hint">{t.noIncoming}</p> : null}
        <ul className="rx-crates__list">
          {incoming.map((c) => (
            <li key={c.id} className="rx-crates__crate">
              <p className="rx-crates__head">
                <strong className="rx-ltr">{c.code}</strong> ← {c.otherEnd} · {t.parcels(c.parcels)}
              </p>
              <p className="rx-field__hint">{t.receiveHint}</p>
              <form
                className="rx-crates__receive"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  start(async () => {
                    const r = await receiveCrate(
                      c.id,
                      String(fd.get("seal") ?? ""),
                      String(fd.get("awbs") ?? ""),
                    );
                    if (r.ok && r.summary) {
                      setSummary(r.summary);
                      setMsg(null);
                    } else show(r, "");
                  });
                }}
              >
                <label className="rx-field">
                  <span className="rx-field__label">{t.seal}</span>
                  <input className="rx-input rx-ltr" name="seal" autoComplete="off" />
                </label>
                <textarea
                  id={`awbs-${c.id}`}
                  className="rx-input rx-ltr"
                  name="awbs"
                  rows={4}
                  aria-label={t.receiveHint}
                />
                <CameraScan
                  lang={lang}
                  onCode={(awb) => {
                    const box = document.getElementById(
                      `awbs-${c.id}`,
                    ) as HTMLTextAreaElement | null;
                    if (box) box.value = appendScan(box.value, awb);
                  }}
                />
                <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                  {t.receiveBtn}
                </button>
              </form>
            </li>
          ))}
        </ul>
        {summary ? (
          <div
            className={`rx-crates__summary${needsAttention(summary) ? " is-bad" : ""}`}
            role="status"
          >
            <p>
              <strong>{t.result(summary)}</strong>
            </p>
            <p>{summary.sealIntact ? t.sealOk : t.sealBad}</p>
            {summary.missing.length ? (
              <p>
                {t.missing}: <span className="rx-ltr">{summary.missing.join(", ")}</span>
              </p>
            ) : null}
            {summary.extra.length ? (
              <p>
                {t.extra}: <span className="rx-ltr">{summary.extra.join(", ")}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
