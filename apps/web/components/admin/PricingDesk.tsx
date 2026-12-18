"use client";

import { useState, useTransition } from "react";
import { changePercent, isBigChange } from "@raftaar/domain";
import {
  activateRuleSet,
  addTaxRule,
  cloneRuleSet,
  deleteDraft,
  type PreviewRow,
  previewRuleSet,
  type PricingResult,
  updateDraftRate,
} from "../../app/admin/pricing/actions";

export interface RuleSetRow {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly status: string;
  readonly note?: string | null;
  readonly sourceVersion?: number | null;
  readonly rates: readonly {
    id?: string;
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
  const [preview, setPreview] = useState<{ id: string; rows: PreviewRow[] } | null>(null);
  const hasDraft = sets.some((s) => s.status === "DRAFT");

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
          Bookings use the ACTIVE list. To change prices, copy the live list into a draft and edit
          it; to roll back, copy an older list. A draft goes live when an admin who did not create
          or edit it presses Activate. Parcels already booked keep their price. Prices below are
          before tax; the columns with tax show what the customer pays.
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
                  {s.rates.map((r) =>
                    s.status === "DRAFT" && r.id ? (
                      <tr key={r.id}>
                        <td>{r.tier}</td>
                        <td>{r.service}</td>
                        <td className="rx-ltr">
                          {r.from / 1000}–{r.to / 1000} kg
                        </td>
                        <td colSpan={4}>
                          <form
                            className="rx-rate-edit"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const fd = new FormData(e.currentTarget);
                              start(async () => show(await updateDraftRate(fd), "Row saved."));
                            }}
                          >
                            <input type="hidden" name="rate" value={r.id} />
                            <label>
                              Rs{" "}
                              <input
                                className="rx-input rx-ltr"
                                name="base"
                                defaultValue={r.base / 100}
                                size={6}
                                inputMode="numeric"
                                aria-label="Price before tax"
                              />
                            </label>
                            <label>
                              extra kg Rs{" "}
                              <input
                                className="rx-input rx-ltr"
                                name="per_kg"
                                defaultValue={r.perKg / 100}
                                size={5}
                                inputMode="numeric"
                                aria-label="Each extra kg"
                              />
                            </label>
                            <label>
                              COD %{" "}
                              <input
                                className="rx-input rx-ltr"
                                name="cod_pct"
                                defaultValue={r.codBps / 100}
                                size={4}
                                inputMode="decimal"
                                aria-label="COD fee percent"
                              />
                            </label>
                            <label>
                              min Rs{" "}
                              <input
                                className="rx-input rx-ltr"
                                name="cod_min"
                                defaultValue={r.codMin / 100}
                                size={4}
                                inputMode="numeric"
                                aria-label="COD fee minimum"
                              />
                            </label>
                            <button
                              type="submit"
                              className="rx-btn rx-btn--secondary"
                              disabled={pending}
                            >
                              Save
                            </button>
                          </form>
                        </td>
                      </tr>
                    ) : (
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
                    ),
                  )}
                </tbody>
              </table>
            </div>
            {s.rates[0] ? (
              <p className="rx-field__hint">
                COD fee: {s.rates[0].codBps / 100}% (minimum {rs(s.rates[0].codMin)})
              </p>
            ) : null}
            {s.note || s.sourceVersion ? (
              <p className="rx-field__hint">
                {s.sourceVersion ? `Copied from v${s.sourceVersion}. ` : ""}
                {s.note ?? ""}
              </p>
            ) : null}
            {s.status === "DRAFT" ? (
              <p>
                <button
                  type="button"
                  className="rx-btn rx-btn--secondary"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const rows = await previewRuleSet(s.id);
                      if (rows) setPreview({ id: s.id, rows });
                      else setMsg({ ok: false, message: "Could not load the preview." });
                    })
                  }
                >
                  Compare with live prices
                </button>{" "}
                <button
                  type="button"
                  className="rx-btn rx-btn--secondary"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(`Delete draft v${s.version}?`))
                      start(async () =>
                        show(await deleteDraft(s.id), `Draft v${s.version} deleted.`),
                      );
                  }}
                >
                  Delete draft
                </button>
              </p>
            ) : null}
            {preview?.id === s.id ? (
              <div
                className="rx-rate-table"
                role="region"
                aria-label="Compare with live"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Tier</th>
                      <th>Service</th>
                      <th>Weight</th>
                      <th>Live</th>
                      <th>This list</th>
                      <th>Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((p) => {
                      const pct = changePercent(p.liveMinor, p.priceMinor);
                      return (
                        <tr key={`${p.tier}-${p.service}-${p.weightG}`}>
                          <td>{p.tier}</td>
                          <td>{p.service}</td>
                          <td className="rx-ltr">{p.weightG / 1000} kg</td>
                          <td>{p.liveMinor === null ? "—" : rs(p.liveMinor)}</td>
                          <td>{p.priceMinor === null ? "no rate" : rs(p.priceMinor)}</td>
                          <td>
                            {pct === null ? (
                              "—"
                            ) : (
                              <span
                                className={`rx-chip ${isBigChange(pct) ? "rx-chip--danger" : ""}`}
                              >
                                {pct > 0 ? "+" : ""}
                                {pct}%
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
            {s.status !== "DRAFT" && !hasDraft ? (
              <form
                className="rx-crates__receive"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  start(async () =>
                    show(
                      await cloneRuleSet(fd),
                      "Draft made. Edit it, then ask another admin to activate it.",
                    ),
                  );
                }}
              >
                <input type="hidden" name="source" value={s.id} />
                <input
                  className="rx-input"
                  name="name"
                  required
                  minLength={3}
                  maxLength={120}
                  placeholder={
                    s.status === "RETIRED" ? `Roll back to v${s.version}` : "Name of the new list"
                  }
                />
                <input
                  className="rx-input"
                  name="note"
                  maxLength={500}
                  placeholder="Why (optional)"
                />
                <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                  {s.status === "RETIRED"
                    ? `Roll back to v${s.version} (as a draft)`
                    : "Copy to a new draft"}
                </button>
              </form>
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
