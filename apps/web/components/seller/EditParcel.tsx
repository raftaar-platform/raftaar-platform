"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  cancelParcel,
  type EditResult,
  restoreVersion,
  saveEdit,
} from "../../app/seller/parcels/[awb]/actions";
import {
  changedFields,
  gramsToKg,
  localPhone,
  type ParcelHistory,
} from "../../lib/booking/edit-parcel";
import { EDIT_TEXT } from "../../lib/booking/edit-parcel-text";
import { Banner } from "../ui/Feedback";

const rs = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
const when = (iso: string, lang: "en" | "ur") =>
  new Date(iso).toLocaleString(lang === "ur" ? "ur-PK" : "en-PK", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });

export function EditParcel({
  lang,
  history,
  cities,
}: {
  readonly lang: "en" | "ur";
  readonly history: ParcelHistory;
  readonly cities: readonly { id: string; name: string }[];
}) {
  const t = EDIT_TEXT[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [sure, setSure] = useState(false);
  const c = history.current;
  const cityName = (id: string) => cities.find((x) => x.id === id)?.name ?? "—";

  const run =
    (fn: (f: FormData) => Promise<EditResult>, okText: (r: EditResult) => string) =>
    (form: FormData) =>
      start(async () => {
        const r = await fn(form);
        setMsg(
          r.ok ? { tone: "success", text: okText(r) } : { tone: "danger", text: t.errors[r.error] },
        );
        setSure(false);
        router.refresh();
      });

  return (
    <div className="rx-edit">
      {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
      {!history.editable ? <Banner tone="info">{t.lockedNote}</Banner> : null}

      {history.editable ? (
        <section className="rx-card" aria-labelledby="edit-h">
          <h2 id="edit-h" className="rx-h3" style={{ marginTop: 0 }}>
            {t.editTitle}
          </h2>
          <p className="rx-field__hint">{t.editHint}</p>
          <form
            key={history.version}
            action={run(saveEdit, (r) => t.saved(r.ok && r.totalMinor ? rs(r.totalMinor) : "—"))}
            className="rx-kyc__form"
          >
            <input type="hidden" name="awb" value={history.awb} />
            <input type="hidden" name="version" value={history.version} />
            <label className="rx-field">
              <span className="rx-field__label">{t.name}</span>
              <input
                name="name"
                className="rx-input"
                dir="auto"
                defaultValue={c.name}
                maxLength={120}
                required
              />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">{t.phone}</span>
              <input
                name="phone"
                className="rx-input rx-ltr"
                dir="ltr"
                inputMode="tel"
                defaultValue={localPhone(c.phone)}
                required
              />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">{t.email}</span>
              <input
                name="email"
                type="email"
                className="rx-input rx-ltr"
                dir="ltr"
                defaultValue={c.email ?? ""}
              />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">{t.address}</span>
              <textarea
                name="address"
                className="rx-input"
                dir="auto"
                rows={2}
                defaultValue={c.address}
                maxLength={500}
                required
              />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">{t.city}</span>
              <select name="city" className="rx-input" defaultValue={c.city} required>
                {cities.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="rx-edit__row">
              <label className="rx-field">
                <span className="rx-field__label">{t.weight}</span>
                <input
                  name="weight"
                  className="rx-input rx-ltr"
                  dir="ltr"
                  inputMode="decimal"
                  defaultValue={gramsToKg(c.weightG)}
                  required
                />
              </label>
              <label className="rx-field">
                <span className="rx-field__label">{t.cod}</span>
                <input
                  name="cod"
                  className="rx-input rx-ltr"
                  dir="ltr"
                  inputMode="numeric"
                  defaultValue={String(c.codMinor / 100)}
                />
              </label>
              <label className="rx-field">
                <span className="rx-field__label">{t.declared}</span>
                <input
                  name="declared"
                  className="rx-input rx-ltr"
                  dir="ltr"
                  inputMode="numeric"
                  defaultValue={String(c.declaredMinor / 100)}
                />
              </label>
            </div>
            <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
              {t.save}
            </button>
          </form>
        </section>
      ) : null}

      <section className="rx-card" aria-labelledby="versions-h">
        <h2 id="versions-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.versionsTitle}
        </h2>
        {history.versions.length === 0 ? <p className="rx-field__hint">{t.versionsNone}</p> : null}
        <ol className="rx-edit__versions">
          {history.versions.map((v) => {
            const diff = changedFields(v.details, c);
            return (
              <li key={v.no} className="rx-edit__version">
                <strong>{t.version(v.no, when(v.savedAt, lang))}</strong>
                <p dir="auto">
                  {v.details.name} · {v.details.address}, {cityName(v.details.city)} ·{" "}
                  {gramsToKg(v.details.weightG)} kg
                  {v.details.codMinor ? ` · ${rs(v.details.codMinor)}` : ""}
                </p>
                {diff.length ? (
                  <p className="rx-field__hint">
                    {t.differs}: {diff.map((k) => t.fields[k]).join("، ")}
                  </p>
                ) : null}
                {history.editable && diff.length ? (
                  <form action={run(restoreVersion, () => t.restored)}>
                    <input type="hidden" name="awb" value={history.awb} />
                    <input type="hidden" name="version" value={history.version} />
                    <input type="hidden" name="no" value={v.no} />
                    <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending}>
                      {t.restore}
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {history.cancellable ? (
        <section className="rx-card" aria-labelledby="cancel-h">
          <h2 id="cancel-h" className="rx-h3" style={{ marginTop: 0 }}>
            {t.cancelTitle}
          </h2>
          <p className="rx-field__hint">{t.cancelHint}</p>
          <form action={run(cancelParcel, () => t.cancelled)} className="rx-kyc__form">
            <input type="hidden" name="awb" value={history.awb} />
            <label className="rx-field">
              <span className="rx-field__label">{t.reason}</span>
              <input
                name="reason"
                className="rx-input"
                dir="auto"
                minLength={3}
                maxLength={300}
                required
              />
            </label>
            {sure ? (
              <>
                <p className="rx-buyer__warn">{t.cancelSure}</p>
                <div className="rx-buyer__row">
                  <button type="submit" className="rx-btn rx-btn--danger" disabled={pending}>
                    {t.cancelYes}
                  </button>
                  <button
                    type="button"
                    className="rx-btn rx-btn--secondary"
                    onClick={() => setSure(false)}
                  >
                    {t.cancelNo}
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="rx-btn rx-btn--secondary"
                onClick={() => setSure(true)}
              >
                {t.cancelBtn}
              </button>
            )}
          </form>
        </section>
      ) : null}
    </div>
  );
}
