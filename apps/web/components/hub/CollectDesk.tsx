"use client";

import { useState, useTransition } from "react";
import { collectParcel, sendCollectionCode } from "../../app/hub/collect/actions";
import { type CollectResult, COLLECT_TEXT, type Waiting } from "../../lib/rider/collection";
import { PhotoPick } from "../ui/PhotoPick";

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;

function Row({
  lang,
  node,
  w,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly w: Waiting;
}) {
  const t = COLLECT_TEXT[lang];
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [done, setDone] = useState(false);
  if (done) return <li className="rx-crates__msg is-ok">{t.done(w.awb)}</li>;
  return (
    <li className="rx-crates__crate">
      <p className="rx-crates__head">
        <strong className="rx-ltr">{w.awb}</strong> · {w.name} ·{" "}
        <span className={`rx-chip ${w.codMinor > 0 ? "rx-chip--danger" : "rx-chip--success"}`}>
          {w.codMinor > 0 ? t.cod(rs(w.codMinor)) : t.prepaid}
        </span>
      </p>
      {note ? (
        <p
          className={`rx-crates__msg is-${note.ok ? "ok" : "bad"}`}
          role={note.ok ? "status" : "alert"}
        >
          {note.text}
        </p>
      ) : null}
      {w.locked ? <p className="rx-field__hint">{t.lockedNote}</p> : null}
      <button
        type="button"
        className="rx-btn rx-btn--ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await sendCollectionCode(node, w.awb);
            setNote(
              r.ok
                ? { ok: true, text: r.emailed ? t.sent : t.noEmail }
                : { ok: false, text: t.results.failed ?? "" },
            );
          })
        }
      >
        {w.codeSentAt ? t.resend : t.sendCode}
      </button>
      <form
        className="rx-crates__receive"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          start(async () => {
            const r: CollectResult = await collectParcel(fd);
            if (r === "ok") setDone(true);
            else setNote({ ok: false, text: t.results[r] ?? t.results.failed ?? "" });
          });
        }}
      >
        <input type="hidden" name="node" value={node} />
        <input type="hidden" name="parcel" value={w.id} />
        <input type="hidden" name="awb" value={w.awb} />
        <label className="rx-field">
          <span className="rx-field__label">{t.code}</span>
          <input
            className="rx-input rx-ltr"
            name="code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoComplete="off"
          />
        </label>
        <label className="rx-field">
          <span className="rx-field__label">{t.receiver}</span>
          <input className="rx-input" name="receiver" required minLength={2} maxLength={80} />
        </label>
        <div className="rx-field">
          <span className="rx-field__label">{t.photo}</span>
          <PhotoPick lang={lang} name="photo" accept="image/jpeg,image/png" />
        </div>
        <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
          {t.hand}
        </button>
      </form>
    </li>
  );
}

export function CollectDesk({
  lang,
  node,
  waiting,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly waiting: readonly Waiting[];
}) {
  const t = COLLECT_TEXT[lang];
  return (
    <section className="rx-card rx-crates__box">
      {waiting.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
      <ul className="rx-crates__list">
        {waiting.map((w) => (
          <Row key={w.id} lang={lang} node={node} w={w} />
        ))}
      </ul>
    </section>
  );
}
