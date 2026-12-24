"use client";

import { useState, useTransition } from "react";
import { closeCount, type CountResult, scanStock, startCount } from "../../app/hub/count/actions";
import { COUNT_TEXT } from "../../lib/hub/stock-count";
import type { HubPhoto } from "../../lib/hub/hub-photos";
import { CameraScan } from "../ui/CameraScan";
import { HubPhotoAttach, HubPhotoStrip } from "./HubPhotoAttach";

export interface ClosedCount {
  readonly id?: string;
  readonly date: string;
  readonly expected: number;
  readonly counted: number;
  readonly missing: readonly string[];
  readonly extra: readonly string[];
  readonly note: string | null;
}

export function CountDesk({
  lang,
  node,
  photos,
  todayClosed,
  history,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly photos: Readonly<Record<string, readonly HubPhoto[]>>;
  readonly todayClosed: ClosedCount | null;
  readonly history: readonly ClosedCount[];
}) {
  const t = COUNT_TEXT[lang];
  const [pending, start] = useTransition();
  const [count, setCount] = useState<string | null>(null);
  const [scanned, setScanned] = useState(0);
  const [awb, setAwb] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<ClosedCount | null>(todayClosed);

  const fail = (r: CountResult) => setErr(r.ok ? null : t.errors[r.error]);
  const scan = (value: string) =>
    start(async () => {
      if (!count) return;
      const r = await scanStock(count, value);
      fail(r);
      if (r.ok) {
        setScanned(r.scanned ?? scanned);
        setAwb("");
      }
    });

  const summary = (c: ClosedCount) => (
    <div className={`rx-crates__summary${c.missing.length || c.extra.length ? " is-bad" : ""}`}>
      <p>
        {t.expected}: <strong>{c.expected}</strong> · {t.counted}: <strong>{c.counted}</strong>
      </p>
      {c.missing.length === 0 && c.extra.length === 0 ? <p>{t.allOk}</p> : null}
      {c.missing.length ? (
        <p>
          {t.missing}: <span className="rx-ltr">{c.missing.join(", ")}</span>
        </p>
      ) : null}
      {c.extra.length ? (
        <p>
          {t.extra}: <span className="rx-ltr">{c.extra.join(", ")}</span>
        </p>
      ) : null}
      {c.note ? <p>{c.note}</p> : null}
      {c.id ? <HubPhotoStrip lang={lang} photos={photos[c.id] ?? []} /> : null}
    </div>
  );

  return (
    <div className="rx-crates">
      {err ? (
        <p className="rx-crates__msg is-bad" role="alert">
          {err}
        </p>
      ) : null}
      {done ? (
        <section className="rx-card rx-crates__box">
          <h2>{t.result}</h2>
          {summary(done)}
        </section>
      ) : !count ? (
        <section className="rx-card rx-crates__box">
          <p className="rx-field__hint">{t.hint}</p>
          <button
            type="button"
            className="rx-btn rx-btn--primary rx-btn--lg"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await startCount(node);
                fail(r);
                if (r.ok && r.id) setCount(r.id);
              })
            }
          >
            {t.start}
          </button>
        </section>
      ) : (
        <>
          <section className="rx-card rx-crates__box">
            <p className="rx-field__hint">{t.hint}</p>
            <p className="rx-counter__num" aria-live="polite" style={{ fontSize: 48 }}>
              {scanned}
            </p>
            <p>{t.scanned(scanned)}</p>
            <form
              className="rx-crates__row"
              onSubmit={(e) => {
                e.preventDefault();
                scan(awb);
              }}
            >
              <label className="rx-field">
                <span className="rx-field__label">{t.scan}</span>
                <input
                  className="rx-input rx-ltr"
                  value={awb}
                  onChange={(e) => setAwb(e.target.value)}
                  autoComplete="off"
                  autoFocus
                />
              </label>
              <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                {t.add}
              </button>
            </form>
            <CameraScan lang={lang} onCode={(a) => scan(a)} />
            <HubPhotoAttach
              lang={lang}
              node={node}
              subject="count"
              refId={count}
              photos={photos[count] ?? []}
            />
          </section>
          <section className="rx-card rx-crates__box">
            <h2>{t.close}</h2>
            <form
              className="rx-crates__receive"
              onSubmit={(e) => {
                e.preventDefault();
                const note = String(new FormData(e.currentTarget).get("note") ?? "");
                start(async () => {
                  const r = await closeCount(count, note);
                  fail(r);
                  if (r.ok && r.result && typeof r.result === "object") {
                    const o = r.result as Record<string, unknown>;
                    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
                    setDone({
                      date: "",
                      expected: Number(o.expected) || 0,
                      counted: Number(o.counted) || 0,
                      missing: list(o.missing),
                      extra: list(o.extra),
                      note: note.trim() || null,
                    });
                  }
                });
              }}
            >
              <label className="rx-field">
                <span className="rx-field__label">{t.note}</span>
                <textarea className="rx-input" name="note" rows={2} maxLength={1000} />
              </label>
              <p className="rx-field__hint">{t.closeHint}</p>
              <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                {t.close}
              </button>
            </form>
          </section>
        </>
      )}
      {history.length ? (
        <section className="rx-card rx-crates__box">
          <h2>{t.history}</h2>
          {history.map((h) => (
            <div key={h.date}>
              <p className="rx-crates__head">
                <strong className="rx-ltr">{h.date}</strong>
              </p>
              {summary(h)}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
