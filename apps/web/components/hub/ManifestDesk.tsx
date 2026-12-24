"use client";

import { useState, useTransition } from "react";
import { shareText } from "../../lib/hub/handover";
import {
  addCrate,
  issueHandover,
  lockManifest,
  type ManifestResult,
  newManifest,
  setBilty,
  setCarrier,
} from "../../app/hub/manifests/actions";
import { MANIFEST_TEXT } from "../../lib/hub/manifests";

export interface Corridor {
  readonly id: string;
  readonly label: string;
}
export interface SealedCrate {
  readonly id: string;
  readonly code: string;
  readonly seal: string;
  readonly corridor: string;
}
export interface ManifestRow {
  readonly id: string;
  readonly code: string;
  readonly corridor: string;
  readonly route: string;
  readonly vehicle: string;
  readonly driver: string;
  readonly crates: readonly { code: string; seal: string }[];
  /** Conductor who confirmed the handover (T-133), if any. */
  readonly conductor: string | null;
  /** Carrier contract label (T-149), if set. */
  readonly carrier?: string | null;
  /** The bus or truck company's bilty number (T-156), if set. */
  readonly bilty?: string | null;
}
export interface ContractOption {
  readonly id: string;
  readonly label: string;
  readonly corridor: string | null;
  readonly perTrip: boolean;
}

export function ManifestDesk({
  lang,
  corridors,
  sealed,
  drafts,
  departed,
  contracts = [],
}: {
  readonly lang: "en" | "ur";
  readonly corridors: readonly Corridor[];
  readonly sealed: readonly SealedCrate[];
  readonly drafts: readonly ManifestRow[];
  readonly departed: readonly ManifestRow[];
  readonly contracts?: readonly ContractOption[];
}) {
  const t = MANIFEST_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [issued, setIssued] = useState<{ id: string; url: string; code: string } | null>(null);
  const [find, setFind] = useState("");
  const shown = departed.filter((m) => {
    const q = find.trim().toUpperCase();
    return !q || m.code.toUpperCase().includes(q) || (m.bilty ?? "").toUpperCase().includes(q);
  });
  const handover = (m: ManifestRow) =>
    m.conductor ? (
      <p className="rx-crates__msg is-ok">{t.handedOver(m.conductor)}</p>
    ) : (
      <div className="rx-handover">
        <button
          type="button"
          className="rx-btn rx-btn--ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await issueHandover(m.id);
              if (r.ok) {
                setIssued({
                  id: m.id,
                  url: `${window.location.origin}/m/${r.token}`,
                  code: r.code,
                });
                setMsg(null);
              } else show(r);
            })
          }
        >
          {t.link}
        </button>
        {issued?.id === m.id ? (
          <div className="rx-handover__box">
            <p className="rx-field__hint">{t.linkHint}</p>
            <p className="rx-ltr rx-handover__url">{issued.url}</p>
            <p>
              {t.code}: <strong className="rx-ltr rx-handover__code">{issued.code}</strong>
            </p>
            <a
              className="rx-btn rx-btn--secondary"
              href={`https://wa.me/?text=${encodeURIComponent(shareText(issued.url, m.code))}`}
              target="_blank"
              rel="noreferrer"
            >
              {t.share}
            </a>
          </div>
        ) : (
          <p className="rx-field__hint">{t.waiting}</p>
        )}
      </div>
    );
  const show = (r: ManifestResult) =>
    setMsg(r.ok ? { tone: "ok", text: t.ok } : { tone: "bad", text: t.errors[r.error] });

  if (corridors.length === 0) return <p className="rx-field__hint">{t.noCorridor}</p>;

  return (
    <div className="rx-crates">
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}

      <section className="rx-card rx-crates__box">
        <h2>{t.newManifest}</h2>
        <form
          className="rx-crates__row"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const fd = new FormData(f);
            start(async () => {
              const r = await newManifest(
                String(fd.get("corridor") ?? ""),
                String(fd.get("vehicle") ?? ""),
                String(fd.get("driver") ?? ""),
                String(fd.get("phone") ?? ""),
              );
              show(r);
              if (r.ok) f.reset();
            });
          }}
        >
          <label className="rx-field">
            <span className="rx-field__label">{t.route}</span>
            <select className="rx-input rx-select" name="corridor">
              {corridors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.vehicle}</span>
            <input className="rx-input rx-ltr" name="vehicle" required autoComplete="off" />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.driver}</span>
            <input className="rx-input" name="driver" autoComplete="off" />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.phone}</span>
            <input className="rx-input rx-ltr" name="phone" inputMode="tel" autoComplete="off" />
          </label>
          <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
            {t.create}
          </button>
        </form>
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.drafts}</h2>
        {drafts.length === 0 ? <p className="rx-field__hint">{t.noDrafts}</p> : null}
        <ul className="rx-crates__list">
          {drafts.map((m) => {
            const fits = sealed.filter((c) => c.corridor === m.corridor);
            return (
              <li key={m.id} className="rx-crates__crate">
                <p className="rx-crates__head">
                  <strong className="rx-ltr">{m.code}</strong> {m.route} ·{" "}
                  <span className="rx-ltr">{m.vehicle}</span> · {t.crates(m.crates.length)}
                </p>
                {(() => {
                  const fit = contracts.filter((c) => !c.corridor || c.corridor === m.corridor);
                  return fit.length ? (
                    <form
                      className="rx-crates__row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fd = new FormData(e.currentTarget);
                        start(async () => {
                          const err = await setCarrier(
                            m.id,
                            String(fd.get("contract") ?? ""),
                            String(fd.get("trip") ?? ""),
                          );
                          setMsg(err ? { tone: "bad", text: err } : { tone: "ok", text: "✓" });
                        });
                      }}
                    >
                      <label className="rx-field">
                        <span className="rx-field__label">
                          {lang === "ur" ? "کیریئر معاہدہ" : "Carrier contract"}
                        </span>
                        <select className="rx-input rx-select" name="contract" defaultValue="">
                          <option value="" disabled>
                            {m.carrier ?? "—"}
                          </option>
                          {fit.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="rx-field">
                        <span className="rx-field__label">
                          {lang === "ur"
                            ? "طے شدہ کرایہ (فی ٹرپ، روپے)"
                            : "Agreed fare (per trip, Rs)"}
                        </span>
                        <input className="rx-input rx-ltr" name="trip" inputMode="numeric" />
                      </label>
                      <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                        {lang === "ur" ? "محفوظ" : "Save"}
                      </button>
                    </form>
                  ) : null;
                })()}
                {m.crates.length ? (
                  <p className="rx-ltr">
                    {m.crates.map((c) => `${c.code} (${c.seal})`).join(", ")}
                  </p>
                ) : null}
                {fits.length === 0 ? (
                  <p className="rx-field__hint">{t.noSealed}</p>
                ) : (
                  <form
                    className="rx-crates__row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const crate = String(new FormData(e.currentTarget).get("crate") ?? "");
                      start(async () => show(await addCrate(m.id, crate)));
                    }}
                  >
                    <label className="rx-field">
                      <span className="rx-field__label">{t.addCrate}</span>
                      <select className="rx-input rx-select rx-ltr" name="crate">
                        {fits.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} · {t.seal} {c.seal}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                      {t.add}
                    </button>
                  </form>
                )}
                {handover(m)}
                <p className="rx-field__hint">{t.lockWarn}</p>
                <button
                  type="button"
                  className="rx-btn rx-btn--primary"
                  disabled={pending || m.crates.length === 0}
                  onClick={() => {
                    if (window.confirm(t.lockWarn))
                      start(async () => show(await lockManifest(m.id)));
                  }}
                >
                  {t.lock}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rx-card rx-crates__box">
        <h2>{t.departed}</h2>
        {departed.length === 0 ? <p className="rx-field__hint">{t.noDeparted}</p> : null}
        {departed.length > 0 ? (
          <label className="rx-field">
            <span className="rx-field__label">{t.biltyFind}</span>
            <input
              className="rx-input rx-ltr"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </label>
        ) : null}
        <ul className="rx-crates__list">
          {shown.map((m) => (
            <li key={m.id} className="rx-crates__crate">
              <p className="rx-crates__head">
                <strong className="rx-ltr">{m.code}</strong> {m.route} ·{" "}
                <span className="rx-ltr">{m.vehicle}</span>
                {m.driver ? ` · ${m.driver}` : ""}
              </p>
              <p className="rx-ltr">
                {m.crates.map((c) => `${c.code} (${t.seal} ${c.seal})`).join(", ")}
              </p>
              <form
                className="rx-crates__row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  start(async () => {
                    const err = await setBilty(m.id, String(fd.get("bilty") ?? ""));
                    setMsg(err ? { tone: "bad", text: err } : { tone: "ok", text: t.biltySaved });
                  });
                }}
              >
                <label className="rx-field">
                  <span className="rx-field__label">{t.bilty}</span>
                  <input
                    className="rx-input rx-ltr"
                    name="bilty"
                    defaultValue={m.bilty ?? ""}
                    maxLength={30}
                  />
                </label>
                <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                  {lang === "ur" ? "محفوظ" : "Save"}
                </button>
              </form>
              {handover(m)}
              <button type="button" className="rx-btn rx-btn--ghost" onClick={() => window.print()}>
                {t.print}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
