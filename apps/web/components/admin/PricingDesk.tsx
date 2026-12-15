"use client";

import { useState, useTransition } from "react";
import { activateRuleSet, addTaxRule, type PricingResult } from "../../app/admin/pricing/actions";

export interface RuleSetRow {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly status: string;
  readonly rates: readonly {
    tier: string;
    service: string;
    from: number;
    to: number;
    base: number;
    perKg: number;
    codBps: number;
    codMin: number;
  }[];
}
export interface TaxRow {
  readonly province: string | null;
  readonly percent: number;
  readonly from: string;
  readonly to: string | null;
  readonly source: string;
}

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
const withTax = (minor: number, pct: number) => rs(Math.round(minor * (1 + pct / 100)));

export function PricingDesk({
  sets,
  taxes,
  provinces,
}: {
  readonly sets: readonly RuleSetRow[];
  readonly taxes: readonly TaxRow[];
  readonly provinces: readonly string[];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<PricingResult | null>(null);
  const show = (r: PricingResult, ok: string) => setMsg(r.ok ? { ok: true, message: ok } : r);

  return (
    <div className="rx-crates">
      {msg ? (
        <p
          className={`rx-crates__msg is-${msg.ok ? "ok" : "bad"}`}
          role={msg.ok ? "status" : "alert"}
        >
          {msg.message}
        </p>
      ) : null}

      <section className="rx-card rx-crates__box">
        <h2>Rate lists</h2>
        <p className="rx-field__hint">
          Bookings use the ACTIVE list. A draft goes live when an admin who did not create it
          presses Activate. Prices below are before tax; the columns with tax show what the customer
          pays.
        </p>
        {sets.map((s) => (
          <details key={s.id} className="rx-faq__item" open={s.status === "DRAFT"}>
            <summary>
              <span>
                v{s.version} · {s.name}
              </span>
              <span
                className={`rx-chip ${s.status === "ACTIVE" ? "rx-chip--success" : "rx-chip--progress"}`}
              >
                {s.status}
              </span>
            </summary>
            <div
              className="rx-rate-table"
              role="region"
              aria-label={`Rates v${s.version}`}
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Tier</th>
                    <th>Service</th>
                    <th>Weight</th>
                    <th>Before tax</th>
                    <th>+15%</th>
                    <th>+16%</th>
                    <th>Each extra kg</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rates.map((r) => (
                    <tr key={`${r.tier}-${r.service}-${r.from}`}>
                      <td>{r.tier}</td>
                      <td>{r.service}</td>
                      <td className="rx-ltr">
                        {r.from / 1000}–{r.to / 1000} kg
                      </td>
                      <td>{rs(r.base)}</td>
                      <td>{withTax(r.base, 15)}</td>
                      <td>{withTax(r.base, 16)}</td>
                      <td>{r.perKg ? rs(r.perKg) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {s.rates[0] ? (
              <p className="rx-field__hint">
                COD fee: {s.rates[0].codBps / 100}% (minimum {rs(s.rates[0].codMin)})
              </p>
            ) : null}
            {s.status === "DRAFT" ? (
              <button
                type="button"
                className="rx-btn rx-btn--primary"
                disabled={pending}
                onClick={() => {
                  if (window.confirm(`Make v${s.version} the live rate list for all new bookings?`))
                    start(async () =>
                      show(await activateRuleSet(s.id), `v${s.version} is now live.`),
                    );
                }}
              >
                Activate v{s.version}
              </button>
            ) : null}
          </details>
        ))}
      </section>

      <section className="rx-card rx-crates__box">
        <h2>Sales tax on services</h2>
        <p className="rx-field__hint">
          Enter each province from its official notification (PRA, SRB, KPRA, BRA, FBR for
          Islamabad). Tax follows the pickup city&apos;s province. Only finance or the super admin
          can add rules.
        </p>
        {taxes.length ? (
          <ul className="rx-info-list">
            {taxes.map((x) => (
              <li key={`${x.province}-${x.from}`}>
                {x.province ?? "All Pakistan"}: {x.percent}% from {x.from}
                {x.to ? ` to ${x.to}` : ""} ·{" "}
                <a href={x.source} target="_blank" rel="noreferrer">
                  source
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rx-crates__msg is-bad">No tax rules yet: quotes show prices without tax.</p>
        )}
        <form
          className="rx-crates__receive"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const fd = new FormData(f);
            start(async () => {
              const r = await addTaxRule(fd);
              show(r, "Tax rule saved.");
              if (r.ok) f.reset();
            });
          }}
        >
          <label className="rx-field">
            <span className="rx-field__label">Province</span>
            <select className="rx-input rx-select" name="province" required>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Rate (%)</span>
            <input className="rx-input rx-ltr" name="percent" inputMode="decimal" required />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Starts on</span>
            <input className="rx-input rx-ltr" name="from" type="date" required />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Official notification link (https)</span>
            <input className="rx-input rx-ltr" name="source" type="url" required />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">Notes (optional)</span>
            <input className="rx-input" name="notes" />
          </label>
          <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
            Save tax rule
          </button>
        </form>
      </section>
    </div>
  );
}
