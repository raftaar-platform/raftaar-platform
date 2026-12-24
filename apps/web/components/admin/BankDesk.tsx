"use client";

import { useActionState, useState, useTransition } from "react";
import { type ImportState, importLines, matchLine } from "../../app/admin/bank/actions";
import { MATCH_TEXT } from "../../lib/admin/bank-lines";

import { Banner } from "../ui/Feedback";
import { rs } from "../../lib/shared/format";

export interface OpenDeposit {
  readonly id: string;
  readonly node: string;
  readonly amountMinor: number;
  readonly slip: string;
  readonly on: string;
  readonly ageDays: number;
  readonly late: boolean;
  readonly hasPhoto: boolean;
}
export interface OpenLine {
  readonly id: string;
  readonly channel: string;
  readonly on: string;
  readonly amountMinor: number;
  readonly reference: string;
}

const START: ImportState = { result: null, bad: [], error: null };
const IMPORT_ERR = {
  empty: "Paste at least one row",
  not_finance: "Only finance or admin can import",
  bad_line: "Some rows could not be read",
  failed: "Could not save. Try again.",
} as const;

function LineRow({
  line,
  deposits,
}: {
  readonly line: OpenLine;
  readonly deposits: readonly OpenDeposit[];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const same = deposits.filter((d) => d.amountMinor === line.amountMinor);
  return (
    <li className="rx-crates__crate">
      <p className="rx-crates__head">
        <span className="rx-chip">{line.channel}</span> {line.on} ·{" "}
        <strong>{rs(line.amountMinor)}</strong> · <span className="rx-ltr">{line.reference}</span>
      </p>
      {msg ? (
        <p className="rx-crates__msg is-bad" role="alert">
          {msg}
        </p>
      ) : null}
      {same.length === 0 ? (
        <p className="rx-field__hint">No open deposit with this amount.</p>
      ) : (
        <form
          className="rx-crates__receive"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              const r = await matchLine(fd);
              setMsg(r === "ok" ? null : MATCH_TEXT[r]);
            });
          }}
        >
          <input type="hidden" name="line" value={line.id} />
          <label className="rx-field">
            <span className="rx-field__label">Deposit</span>
            <select className="rx-input" name="deposit" required>
              {same.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.node} · {d.slip} · {d.on}
                </option>
              ))}
            </select>
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Why they match</span>
            <input className="rx-input" name="note" required minLength={5} maxLength={300} />
          </label>
          <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
            Match
          </button>
        </form>
      )}
    </li>
  );
}

/** Finance: paste statement rows, see what is still open, match by hand with a note (T-139). */
export function BankDesk({
  deposits,
  lines,
}: {
  readonly deposits: readonly OpenDeposit[];
  readonly lines: readonly OpenLine[];
}) {
  const [state, action, importing] = useActionState(importLines, START);
  return (
    <>
      <section className="rx-card" style={{ marginTop: 16 }} aria-labelledby="imp-h">
        <h2 id="imp-h" className="rx-h3" style={{ marginTop: 0 }}>
          Import bank or Raast statement
        </h2>
        <p className="rx-field__hint">
          Copy rows from the bank statement (Excel): date, amount in rupees, reference, and
          optionally BANK or RAAST. Repeated rows are skipped. A row whose reference contains a
          deposit slip number with the same amount is matched automatically.
        </p>
        {state.error ? (
          <Banner tone="danger">
            {IMPORT_ERR[state.error]}
            {state.bad.length ? `: rows ${state.bad.slice(0, 20).join(", ")}` : ""}
          </Banner>
        ) : null}
        {state.result ? (
          <Banner tone="success">
            {state.result.added} added, {state.result.skipped} already there,{" "}
            {state.result.autoMatched} matched automatically.
          </Banner>
        ) : null}
        <form action={action} className="rx-kyc__form">
          <label className="rx-field">
            <span className="rx-field__label">Statement rows</span>
            <textarea className="rx-input rx-ltr" dir="ltr" name="rows" rows={6} required />
          </label>
          <button className="rx-btn rx-btn--primary" type="submit" disabled={importing}>
            {importing ? "Importing…" : "Import"}
          </button>
        </form>
      </section>

      <section className="rx-card" style={{ marginTop: 16 }} aria-labelledby="dep-h">
        <h2 id="dep-h" className="rx-h3" style={{ marginTop: 0 }}>
          Deposits not yet seen in the bank ({deposits.length})
        </h2>
        {deposits.length === 0 ? <p className="rx-field__hint">All deposits are matched.</p> : null}
        <ul className="rx-crates__list">
          {deposits.map((d) => (
            <li key={d.id} className="rx-crates__crate">
              {d.node} · <span className="rx-ltr">{d.slip}</span> · {d.on} ·{" "}
              <strong>{rs(d.amountMinor)}</strong>{" "}
              {d.late ? <span className="rx-chip rx-chip--danger">{d.ageDays} days</span> : null}
              {d.hasPhoto ? null : <span className="rx-chip">no slip photo</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="rx-card" style={{ marginTop: 16 }} aria-labelledby="line-h">
        <h2 id="line-h" className="rx-h3" style={{ marginTop: 0 }}>
          Bank lines not matched ({lines.length})
        </h2>
        {lines.length === 0 ? <p className="rx-field__hint">No open bank lines.</p> : null}
        <ul className="rx-crates__list">
          {lines.map((l) => (
            <LineRow key={l.id} line={l} deposits={deposits} />
          ))}
        </ul>
      </section>
    </>
  );
}
