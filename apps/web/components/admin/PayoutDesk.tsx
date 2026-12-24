"use client";

import { useState, useTransition } from "react";
import { approvePayout, payPayout } from "../../app/admin/payouts/actions";

import { PAY_TEXT, type QueuePayout } from "../../lib/seller/payouts";
import { PhotoPick } from "../ui/PhotoPick";
import { rs } from "../../lib/shared/format";

function Row({ p }: { readonly p: QueuePayout }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [done, setDone] = useState(false);
  if (done) return <li className="rx-crates__msg is-ok">{p.seller}: done</li>;
  const a = p.account;
  return (
    <li className="rx-crates__crate">
      <p className="rx-crates__head">
        <strong>{p.seller}</strong> · {rs(p.amountMinor)} · {p.items} parcels ·{" "}
        <span className={`rx-chip ${p.overdue ? "rx-chip--danger" : ""}`}>
          due {p.dueBy.slice(0, 16).replace("T", " ")}
        </span>
      </p>
      <p className="rx-field__hint">
        {a
          ? `${a.method} · ${a.title} · ${a.bank ?? ""} ··${a.last4}${a.verified ? "" : " (not verified)"}`
          : "No payout account on file"}
      </p>
      {msg ? (
        <p
          className={`rx-crates__msg is-${msg.ok ? "ok" : "bad"}`}
          role={msg.ok ? "status" : "alert"}
        >
          {msg.text}
        </p>
      ) : null}
      {p.status === "DRAFT" ? (
        <button
          type="button"
          className="rx-btn rx-btn--primary"
          disabled={pending || !a}
          onClick={() =>
            start(async () => {
              const r = await approvePayout(p.id);
              if (r === "ok") setDone(true);
              else setMsg({ ok: false, text: PAY_TEXT[r] });
            })
          }
        >
          Approve
        </button>
      ) : p.approvedByMe ? (
        <p className="rx-field__hint">{PAY_TEXT.maker_checker}</p>
      ) : (
        <form
          className="rx-crates__receive"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              const r = await payPayout(fd);
              if (r === "ok") setDone(true);
              else setMsg({ ok: false, text: PAY_TEXT[r] });
            });
          }}
        >
          <input type="hidden" name="payout" value={p.id} />
          <label className="rx-field">
            <span className="rx-field__label">Bank transaction ID</span>
            <input
              className="rx-input rx-ltr"
              dir="ltr"
              name="txn"
              required
              maxLength={40}
              autoComplete="off"
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Sent from Raftaar account (last 4)</span>
            <input
              className="rx-input rx-ltr"
              dir="ltr"
              name="last4"
              required
              maxLength={4}
              autoComplete="off"
            />
          </label>
          <div className="rx-field">
            <span className="rx-field__label">Payment slip photo</span>
            <PhotoPick lang="en" name="slip" accept="image/jpeg,image/png" />
          </div>
          <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
            Mark paid
          </button>
        </form>
      )}
    </li>
  );
}

/** Finance: approve morning drafts, then a second person pays with proof (maker-checker). */
export function PayoutDesk({ queue }: { readonly queue: readonly QueuePayout[] }) {
  const drafts = queue.filter((p) => p.status === "DRAFT");
  const approved = queue.filter((p) => p.status === "APPROVED");
  return (
    <>
      <section className="rx-card rx-crates__box" style={{ marginTop: 16 }}>
        <h2 className="rx-h3" style={{ marginTop: 0 }}>
          To approve ({drafts.length})
        </h2>
        {drafts.length === 0 ? <p className="rx-field__hint">Nothing waiting.</p> : null}
        <ul className="rx-crates__list">
          {drafts.map((p) => (
            <Row key={p.id} p={p} />
          ))}
        </ul>
      </section>
      <section className="rx-card rx-crates__box" style={{ marginTop: 16 }}>
        <h2 className="rx-h3" style={{ marginTop: 0 }}>
          To pay ({approved.length})
        </h2>
        {approved.length === 0 ? <p className="rx-field__hint">Nothing waiting.</p> : null}
        <ul className="rx-crates__list">
          {approved.map((p) => (
            <Row key={p.id} p={p} />
          ))}
        </ul>
      </section>
    </>
  );
}
