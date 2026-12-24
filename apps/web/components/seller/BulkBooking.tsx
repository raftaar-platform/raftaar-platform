"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { bookBulk, type BulkBookResult, previewBulk } from "../../app/seller/book/bulk/actions";
import type { CheckedRow, CheckResult } from "../../lib/booking/bulk-booking";
import { BULK_TEXT, type BulkLang } from "../../lib/booking/bulk-text";
import { rs } from "../../lib/shared/format";

/**
 * Bulk booking (T-055): choose a CSV → every row is checked on the server → the seller sees a
 * preview grid with each row's problems → books all correct rows at once.
 */
export function BulkBooking({
  lang,
  sample = null,
}: {
  readonly lang: BulkLang;
  /** Design gallery only: a checked file to show without uploading. */
  readonly sample?: CheckResult | null;
}) {
  const t = BULK_TEXT[lang];
  const [check, setCheck] = useState<CheckResult | null>(sample);
  const [result, setResult] = useState<BulkBookResult | null>(null);
  const [readError, setReadError] = useState(false);
  const [pending, start] = useTransition();

  const onFile = (file: File | undefined) => {
    setResult(null);
    setReadError(false);
    if (!file) return;
    start(async () => {
      try {
        setCheck(await previewBulk(await file.text()));
      } catch {
        setCheck(null);
        setReadError(true);
      }
    });
  };

  const rows: readonly CheckedRow[] = check?.ok ? check.rows : [];
  const ready = rows.filter((r) => r.payload);
  const onBook = () =>
    start(async () => {
      setResult(await bookBulk(ready.flatMap((r) => (r.payload ? [r.payload] : []))));
    });

  const booked = new Map<number, string>();
  const bookErrors = new Map<number, string>();
  if (result?.ok) {
    for (const r of result.rows) {
      const line = ready.at(r.index)?.line;
      if (line === undefined) continue;
      if (r.ok && r.awb) booked.set(line, r.awb);
      else if (r.error) bookErrors.set(line, t.rowErrors[r.error]);
    }
  }

  const fileError = readError
    ? t.fileErrors.read
    : check && !check.ok
      ? check.error === "header"
        ? t.fileErrors.header((check.missing ?? []).join(", "))
        : t.fileErrors[check.error]
      : result && !result.ok
        ? t.fileErrors[result.error === "too_many" ? "too_many" : "failed"]
        : null;

  return (
    <div className="rx-bulk">
      <section className="rx-card rx-bulk__upload">
        <label className="rx-btn rx-btn--primary rx-bulk__choose">
          {t.choose}
          <input
            type="file"
            accept=".csv,text/csv"
            className="rx-sr-only"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </label>
        <a href="/seller/book/bulk/template" className="rx-btn rx-btn--secondary" download>
          {t.template}
        </a>
        <Link href={`/seller/book?lang=${lang}`} className="rx-bulk__single">
          {t.single}
        </Link>
      </section>

      {pending && !result ? <p aria-live="polite">{check ? t.booking : t.checking}</p> : null}
      {fileError ? (
        <p role="alert" className="rx-book__error">
          {fileError}
        </p>
      ) : null}

      {rows.length ? (
        <section className="rx-card">
          <div className="rx-bulk__summary" aria-live="polite">
            {result?.ok ? (
              <>
                <strong>{t.booked(result.booked, result.failed)}</strong>
                {booked.size ? (
                  <a
                    href={`/seller/labels?awb=${[...booked.values()].join(",")}&lang=${lang}`}
                    className="rx-btn rx-btn--primary rx-btn--sm"
                    target="_blank"
                    rel="noopener"
                  >
                    {t.labels(booked.size)}
                  </a>
                ) : null}
              </>
            ) : (
              <>
                <span className="rx-chip rx-chip--success">{t.ready(ready.length)}</span>
                {rows.length - ready.length ? (
                  <span className="rx-chip rx-chip--danger">
                    {t.problems(rows.length - ready.length)}
                  </span>
                ) : null}
              </>
            )}
          </div>
          <div className="rx-table-wrap">
            <table className="rx-table">
              <thead>
                <tr>
                  <th scope="col">{t.cols.line}</th>
                  <th scope="col">{t.cols.name}</th>
                  <th scope="col">{t.cols.city}</th>
                  <th scope="col" style={{ textAlign: "end" }}>
                    {t.cols.cod}
                  </th>
                  <th scope="col">{result?.ok ? t.cols.awb : t.cols.status}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const awb = booked.get(r.line);
                  const late = bookErrors.get(r.line);
                  return (
                    <tr
                      key={r.line}
                      className={r.errors.length || late ? "rx-bulk__bad" : undefined}
                    >
                      <td data-label={t.cols.line} className="rx-ltr">
                        {r.line}
                      </td>
                      <td data-label={t.cols.name}>{r.name || "—"}</td>
                      <td data-label={t.cols.city}>{r.cityName || "—"}</td>
                      <td data-label={t.cols.cod} className="rx-ltr" style={{ textAlign: "end" }}>
                        {r.codMinor ? rs(r.codMinor) : "—"}
                      </td>
                      <td data-label={result?.ok ? t.cols.awb : t.cols.status}>
                        {awb ? (
                          <Link href={`/track?awb=${awb}&lang=${lang}`} className="rx-ltr">
                            {awb}
                          </Link>
                        ) : r.errors.length ? (
                          <span className="rx-bulk__errors">
                            {r.errors.map((e) => t.rowErrors[e]).join(" · ")}
                          </span>
                        ) : late ? (
                          <span className="rx-bulk__errors">{late}</span>
                        ) : (
                          t.ok
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!result?.ok ? (
            <>
              <p className="rx-field__hint rx-bulk__hint">{t.fixHint}</p>
              <button
                type="button"
                className="rx-btn rx-btn--primary rx-btn--lg"
                disabled={pending || ready.length === 0}
                onClick={onBook}
              >
                {pending ? t.booking : t.book(ready.length)}
              </button>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
