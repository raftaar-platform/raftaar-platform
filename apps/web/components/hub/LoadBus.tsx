"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToCrate, openCrate, sealCrate } from "../../app/hub/crates/actions";
import {
  addCrate,
  issueHandover,
  lockManifest,
  newManifest,
} from "../../app/hub/manifests/actions";
import { CRATE_TEXT } from "../../lib/hub/crates";
import { shareText } from "../../lib/hub/handover";
import {
  currentStep,
  LOAD_STEPS,
  LOAD_TEXT,
  type LoadRoute,
  type LoadStep,
  stepDone,
} from "../../lib/hub/load-bus";
import { MANIFEST_TEXT } from "../../lib/hub/manifests";
import { CameraScan } from "../ui/CameraScan";

/** Guided "Load the bus" (T-547). Same actions as the crate and manifest desks; no new rules. */
export function LoadBus({
  lang,
  node,
  routes,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly routes: readonly LoadRoute[];
}) {
  const t = LOAD_TEXT[lang];
  const ct = CRATE_TEXT[lang];
  const mt = MANIFEST_TEXT[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [corridor, setCorridor] = useState(routes[0]?.corridor ?? "");
  const route = routes.find((r) => r.corridor === corridor) ?? routes[0];
  const [picked, setPicked] = useState<LoadStep | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [issued, setIssued] = useState<{ id: string; url: string; code: string } | null>(null);

  if (!route) return <p className="rx-field__hint">{t.noRoute}</p>;
  const step = picked ?? currentStep(route);
  const open = route.crates.filter((c) => c.status === "OPEN");
  const sealed = route.crates.filter((c) => c.status === "SEALED");
  const draft = route.manifests.find((m) => m.status === "DRAFT");
  const locked = route.manifests.filter((m) => m.status === "LOCKED");

  const done = (ok: boolean, bad?: string) => {
    setMsg(ok ? { tone: "ok", text: t.saved } : { tone: "bad", text: bad ?? ct.errors.failed });
    if (ok) router.refresh();
  };
  const crateRun = (fn: () => ReturnType<typeof openCrate>) =>
    start(async () => {
      const r = await fn();
      done(r.ok, r.ok ? undefined : ct.errors[r.error]);
    });
  const manRun = (fn: () => ReturnType<typeof lockManifest>) =>
    start(async () => {
      const r = await fn();
      done(r.ok, r.ok ? undefined : mt.errors[r.error]);
    });

  const allDone = LOAD_STEPS.every((s) => stepDone(route, s)) && open.length === 0;

  return (
    <div className="rx-loadbus">
      {routes.length > 1 ? (
        <label className="rx-field">
          <span className="rx-field__label">{t.route}</span>
          <select
            className="rx-input rx-select"
            value={route.corridor}
            onChange={(e) => {
              setCorridor(e.target.value);
              setPicked(null);
              setMsg(null);
            }}
          >
            {routes.map((r) => (
              <option key={r.corridor} value={r.corridor}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="rx-loadbus__route">
          {t.route}: <strong className="rx-ltr">{route.label}</strong>
        </p>
      )}

      <ol className="rx-loadbus__steps" aria-label={t.title}>
        {LOAD_STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              className={`rx-loadbus__step${s === step ? " is-current" : ""}${stepDone(route, s) ? " is-done" : ""}`}
              aria-current={s === step ? "step" : undefined}
              onClick={() => {
                setPicked(s);
                setMsg(null);
              }}
            >
              <span className="rx-loadbus__num" aria-hidden="true">
                {stepDone(route, s) ? "✓" : i + 1}
              </span>
              <span>{t.steps[s]}</span>
            </button>
          </li>
        ))}
      </ol>

      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}
      {allDone ? <p className="rx-crates__msg is-ok">{t.allDone}</p> : null}

      <section className="rx-card rx-loadbus__panel" aria-live="polite">
        <p className="rx-muted">{t.stepOf(LOAD_STEPS.indexOf(step) + 1)}</p>
        <h2>{t.steps[step]}</h2>

        {step === "crates" ? (
          <>
            {open.length === 0 ? <p className="rx-field__hint">{t.noOpen}</p> : null}
            {open.map((c) => (
              <div key={c.id} className="rx-crates__crate">
                <p className="rx-crates__head">
                  <strong className="rx-ltr">{c.code}</strong> · {t.parcels(c.parcels)}
                </p>
                <form
                  className="rx-crates__row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    const awb = String(new FormData(f).get("awb") ?? "");
                    start(async () => {
                      const r = await addToCrate(c.id, awb);
                      if (r.ok) {
                        setMsg({ tone: "ok", text: ct.added(r.awb ?? awb) });
                        f.reset();
                        router.refresh();
                      } else setMsg({ tone: "bad", text: ct.errors[r.error] });
                    });
                  }}
                >
                  <label className="rx-field">
                    <span className="rx-field__label">{t.scan(c.code)}</span>
                    <input className="rx-input rx-ltr" name="awb" autoComplete="off" />
                  </label>
                  <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                    {t.add}
                  </button>
                </form>
                <CameraScan
                  lang={lang}
                  onCode={(awb) =>
                    start(async () => {
                      const r = await addToCrate(c.id, awb);
                      if (r.ok) {
                        setMsg({ tone: "ok", text: ct.added(awb) });
                        router.refresh();
                      } else setMsg({ tone: "bad", text: ct.errors[r.error] });
                    })
                  }
                />
              </div>
            ))}
            <div className="rx-loadbus__actions">
              <button
                type="button"
                className={`rx-btn ${open.length ? "rx-btn--ghost" : "rx-btn--primary"}`}
                disabled={pending}
                onClick={() => crateRun(() => openCrate(node, route.destination))}
              >
                {t.openCrate}
              </button>
              {open.some((c) => c.parcels > 0) ? (
                <button
                  type="button"
                  className="rx-btn rx-btn--primary"
                  onClick={() => setPicked("seal")}
                >
                  {t.next}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {step === "seal" ? (
          <>
            {open.filter((c) => c.parcels > 0).length === 0 ? (
              <p className="rx-field__hint">{t.noToSeal}</p>
            ) : null}
            {open
              .filter((c) => c.parcels > 0)
              .map((c) => (
                <form
                  key={c.id}
                  className="rx-crates__row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const seal = String(new FormData(e.currentTarget).get("seal") ?? "");
                    crateRun(() => sealCrate(c.id, seal));
                  }}
                >
                  <label className="rx-field">
                    <span className="rx-field__label">
                      {t.sealNo} · <span className="rx-ltr">{c.code}</span> · {t.parcels(c.parcels)}
                    </span>
                    <input className="rx-input rx-ltr" name="seal" autoComplete="off" />
                  </label>
                  <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                    {t.sealBtn}
                  </button>
                </form>
              ))}
            {sealed.length ? (
              <div className="rx-loadbus__actions">
                <p className="rx-field__hint">{t.sealedWaiting(sealed.length)}</p>
                <button
                  type="button"
                  className="rx-btn rx-btn--primary"
                  onClick={() => setPicked("manifest")}
                >
                  {t.next}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {step === "manifest" ? (
          <>
            {!draft ? (
              <form
                className="rx-loadbus__form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  manRun(() =>
                    newManifest(
                      route.corridor,
                      String(fd.get("vehicle") ?? ""),
                      String(fd.get("driver") ?? ""),
                      String(fd.get("phone") ?? ""),
                    ),
                  );
                }}
              >
                <label className="rx-field">
                  <span className="rx-field__label">{t.vehicle}</span>
                  <input className="rx-input rx-ltr" name="vehicle" autoComplete="off" required />
                </label>
                <label className="rx-field">
                  <span className="rx-field__label">{t.driver}</span>
                  <input className="rx-input" name="driver" autoComplete="off" />
                </label>
                <label className="rx-field">
                  <span className="rx-field__label">{t.phone}</span>
                  <input
                    className="rx-input rx-ltr"
                    name="phone"
                    inputMode="tel"
                    autoComplete="off"
                  />
                </label>
                <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                  {t.create}
                </button>
              </form>
            ) : (
              <>
                <p className="rx-crates__head">
                  <strong className="rx-ltr">{draft.code}</strong> ·{" "}
                  <span className="rx-ltr">{draft.vehicle}</span>
                </p>
                <p className="rx-field__hint">{t.onBus(draft.crates)}</p>
                {sealed.length ? (
                  <button
                    type="button"
                    className="rx-btn rx-btn--secondary"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        let bad: string | undefined;
                        for (const c of sealed) {
                          const r = await addCrate(draft.id, c.id);
                          if (!r.ok) {
                            bad = mt.errors[r.error];
                            break;
                          }
                        }
                        done(!bad, bad);
                      })
                    }
                  >
                    {t.addAll(sealed.length)}
                  </button>
                ) : null}
                <p className="rx-field__hint">{t.lockWarn}</p>
                <button
                  type="button"
                  className="rx-btn rx-btn--primary"
                  disabled={pending || draft.crates === 0}
                  onClick={() =>
                    manRun(async () => {
                      const r = await lockManifest(draft.id);
                      if (r.ok) setPicked("conductor");
                      return r;
                    })
                  }
                >
                  {t.lock}
                </button>
              </>
            )}
          </>
        ) : null}

        {step === "conductor" ? (
          <>
            {locked.length === 0 ? <p className="rx-field__hint">{t.noLocked}</p> : null}
            {locked.map((m) => (
              <div key={m.id} className="rx-crates__crate">
                <p className="rx-crates__head">
                  <strong className="rx-ltr">{m.code}</strong> ·{" "}
                  <span className="rx-ltr">{m.vehicle}</span>
                </p>
                <p className="rx-field__hint">{t.onBus(m.crates)}</p>
                {m.conductor ? (
                  <p className="rx-crates__msg is-ok">{t.confirmed(m.conductor)}</p>
                ) : (
                  <div className="rx-handover">
                    <button
                      type="button"
                      className="rx-btn rx-btn--primary"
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
                          } else setMsg({ tone: "bad", text: mt.errors[r.error] });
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
                          {t.code}:{" "}
                          <strong className="rx-ltr rx-handover__code">{issued.code}</strong>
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
                )}
              </div>
            ))}
          </>
        ) : null}
      </section>
    </div>
  );
}
