"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { counterDropoff, type DropoffActionResult } from "../../app/counter/actions";
import { DROPOFF_TEXT, dropoffLabel, dropoffRowError } from "../../lib/counter/counter-dropoff";
import { scannedAwbs } from "../../lib/hub/hub";
import { Banner } from "../ui/Feedback";

/** Seller drop-off panel on the counter (T-061): scan many labels, receive them here, print receipts. */
export function CounterDropoff({
  lang,
  node,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
}) {
  const t = DROPOFF_TEXT[lang];
  const [text, setText] = useState("");
  const [result, setResult] = useState<DropoffActionResult | null>(null);
  const [pending, start] = useTransition();
  const scan = scannedAwbs(text);

  const receive = () =>
    start(async () => {
      const r = await counterDropoff(node, scan.valid);
      setResult(r);
      if (r.ok) setText("");
    });

  return (
    <section className="rx-card rx-counter__dropoff" aria-labelledby="dropoff-title">
      <h2 id="dropoff-title" className="rx-h3">
        {t.title}
      </h2>
      <p className="rx-field__hint">{t.hint}</p>
      <label className="rx-field">
        <span className="rx-field__label">{t.scan}</span>
        <textarea
          className="rx-input rx-ltr"
          dir="ltr"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <p className="rx-field__hint" aria-live="polite">
        {t.count(scan.valid.length)}
        {scan.invalid.length ? ` · ${t.invalid(scan.invalid.length)}` : ""}
      </p>
      <button
        type="button"
        className="rx-btn rx-btn--primary"
        disabled={pending || scan.valid.length === 0 || scan.valid.length > 200}
        onClick={receive}
      >
        {pending ? t.receiving : t.receive}
      </button>
      {result && !result.ok ? <Banner tone="danger">{t.failed}</Banner> : null}
      {result?.ok ? (
        <div aria-live="polite">
          {result.receipts.length ? (
            <>
              <h3 className="rx-h4">{t.receipts}</h3>
              <ul className="rx-counter__receipts">
                {result.receipts.map((r) => (
                  <li key={r.receiptNo}>
                    <span>
                      <strong>{r.seller}</strong> · {r.count} ·{" "}
                      <span dir="ltr">{dropoffLabel(r.receiptNo)}</span>
                    </span>
                    <Link
                      className="rx-btn rx-btn--secondary"
                      href={`/counter/dropoff/${r.receiptNo}?lang=${lang}`}
                    >
                      {t.print}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <ul className="rx-counter__scans">
            {result.rows.map((r) => (
              <li key={r.awb} className={r.ok ? "is-ok" : "is-bad"}>
                <span dir="ltr" className="rx-ltr">
                  {r.awb}
                </span>{" "}
                — {r.ok ? t.received : `${t.refused}: ${t.errors[dropoffRowError(r.error)]}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
