"use client";

import { useState, useTransition } from "react";
import { RTO_REASONS } from "@raftaar/domain";
import { handOver, makeBatch, type ReturnResult, startReturn } from "../../app/hub/returns/actions";
import { RETURN_TEXT, type SellerGroup } from "../../lib/hub/returns";
import { CameraScan } from "../ui/CameraScan";

export interface OpenBatch {
  readonly id: string;
  readonly code: string;
  readonly seller: string;
}

export function ReturnsDesk({
  lang,
  node,
  groups,
  batches,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly groups: readonly SellerGroup[];
  readonly batches: readonly OpenBatch[];
}) {
  const t = RETURN_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [awb, setAwb] = useState("");
  const [reason, setReason] = useState<string>(RTO_REASONS[0]);
  const show = (r: ReturnResult, ok: string) =>
    setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "bad", text: t.errors[r.error] });

  return (
    <div className="rx-crates">
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}

      <section className="rx-card rx-crates__box">
        <h2>{t.start}</h2>
        <form
          className="rx-crates__row"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await startReturn(node, awb, reason);
              show(r, t.started);
              if (r.ok) setAwb("");
            });
          }}
        >
          <label className="rx-field">
            <span className="rx-field__label">{t.awb}</span>
            <input
              className="rx-input rx-ltr"
              value={awb}
              onChange={(e) => setAwb(e.target.value)}
              autoComplete="off"
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.reason}</span>
            <select
              className="rx-input rx-select"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {RTO_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t.reasons[r]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
            {t.startBtn}
          </button>
        </form>
        <CameraScan lang={lang} mode="one" onCode={(a) => setAwb(a)} />
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.waiting}</h2>
        {groups.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
        <ul className="rx-crates__list">
          {groups.map((g) => (
            <li key={g.sellerId} className="rx-crates__crate">
              <p className="rx-crates__head">
                <strong>{g.seller}</strong> · {g.rows.length}
              </p>
              <ul className="rx-returns__rows">
                {g.rows.map((r) => (
                  <li key={r.awb}>
                    <span className="rx-ltr">{r.awb}</span>
                    {r.reason
                      ? ` · ${t.reasons[r.reason as keyof typeof t.reasons] ?? r.reason}`
                      : ""}
                    {r.batch ? ` · ${t.batched(r.batch)}` : ""}{" "}
                    <span className={`rx-chip rx-sla--${r.sla.status}`}>
                      {t.hoursLeft(r.sla.hoursLeft)}
                    </span>
                  </li>
                ))}
              </ul>
              {g.unbatched > 0 ? (
                <button
                  type="button"
                  className="rx-btn rx-btn--secondary"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await makeBatch(node, g.sellerId);
                      show(r, r.ok && r.code ? t.batched(r.code) : "");
                    })
                  }
                >
                  {t.makeBatch(g.unbatched)}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {batches.length ? (
        <section className="rx-card rx-crates__box">
          <ul className="rx-crates__list">
            {batches.map((b) => (
              <li key={b.id} className="rx-crates__crate">
                <form
                  className="rx-crates__row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = String(new FormData(e.currentTarget).get("name") ?? "");
                    start(async () => {
                      const r = await handOver(b.id, name);
                      show(r, r.ok ? t.handed(r.count ?? 0) : "");
                    });
                  }}
                >
                  <p className="rx-crates__head" style={{ flexBasis: "100%" }}>
                    <strong className="rx-ltr">{b.code}</strong> · {b.seller}
                  </p>
                  <label className="rx-field">
                    <span className="rx-field__label">{t.receivedBy}</span>
                    <input className="rx-input" name="name" required minLength={2} maxLength={80} />
                  </label>
                  <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                    {t.handOver(b.code)}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
