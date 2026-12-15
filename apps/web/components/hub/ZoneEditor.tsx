"use client";

import { useState, useTransition } from "react";
import { saveZone, type ZoneResult } from "../../app/hub/zones/actions";

export interface ZoneRow {
  readonly id: string;
  readonly name: string;
  readonly keywords: readonly string[];
  readonly usualRider: string | null;
  readonly active: boolean;
}

const TEXT = {
  en: {
    add: "New area",
    name: "Area name",
    keywords: "Address words for this area, separated by commas (e.g. F-7, Jinnah Super)",
    rider: "Usual rider",
    none: "None",
    active: "In use",
    save: "Save",
    saved: "Saved",
    hint: "Parcels are put in the first area whose word appears in the receiver address.",
    errors: {
      manager: "Only the hub manager can change areas.",
      name: "Area name: 2–60 letters.",
      rider: "This rider does not belong to this hub.",
      failed: "Could not save. Try again.",
    },
  },
  ur: {
    add: "نیا علاقہ",
    name: "علاقے کا نام",
    keywords: "اس علاقے کے پتے کے الفاظ، کوما سے الگ (مثلاً F-7, Jinnah Super)",
    rider: "معمول کا رائیڈر",
    none: "کوئی نہیں",
    active: "استعمال میں",
    save: "محفوظ کریں",
    saved: "محفوظ ہو گیا",
    hint: "پارسل اس پہلے علاقے میں جاتا ہے جس کا لفظ وصول کنندہ کے پتے میں ہو۔",
    errors: {
      manager: "صرف ہب مینیجر علاقے بدل سکتا ہے۔",
      name: "علاقے کا نام: 2 سے 60 حروف۔",
      rider: "یہ رائیڈر اس ہب کا نہیں۔",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    },
  },
} as const;

function ZoneForm({
  lang,
  node,
  zone,
  riders,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly zone: ZoneRow | null;
  readonly riders: readonly { id: string; name: string }[];
}) {
  const t = TEXT[lang];
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ZoneResult | null>(null);
  return (
    <form
      className="rx-crates__crate rx-crates__receive"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => setRes(await saveZone(fd)));
      }}
    >
      <input type="hidden" name="node" value={node} />
      <input type="hidden" name="id" value={zone?.id ?? ""} />
      <label className="rx-field">
        <span className="rx-field__label">{zone ? zone.name : t.add}</span>
        <input
          className="rx-input"
          name="name"
          defaultValue={zone?.name ?? ""}
          placeholder={t.name}
          required
        />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.keywords}</span>
        <input
          className="rx-input rx-ltr"
          name="keywords"
          defaultValue={zone?.keywords.join(", ") ?? ""}
        />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.rider}</span>
        <select className="rx-input rx-select" name="rider" defaultValue={zone?.usualRider ?? ""}>
          <option value="">{t.none}</option>
          {riders.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input type="checkbox" name="active" defaultChecked={zone ? zone.active : true} />{" "}
        {t.active}
      </label>
      {res ? (
        <p className={`rx-crates__msg is-${res.ok ? "ok" : "bad"}`} role="status">
          {res.ok ? t.saved : t.errors[res.error ?? "failed"]}
        </p>
      ) : null}
      <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
        {t.save}
      </button>
    </form>
  );
}

export function ZoneEditor({
  lang,
  node,
  zones,
  riders,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly zones: readonly ZoneRow[];
  readonly riders: readonly { id: string; name: string }[];
}) {
  return (
    <div className="rx-crates">
      <p className="rx-field__hint">{TEXT[lang].hint}</p>
      <section className="rx-card rx-crates__box rx-crates__list">
        <ZoneForm key="new" lang={lang} node={node} zone={null} riders={riders} />
        {zones.map((z) => (
          <ZoneForm key={z.id} lang={lang} node={node} zone={z} riders={riders} />
        ))}
      </section>
    </div>
  );
}
