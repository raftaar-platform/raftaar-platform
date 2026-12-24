"use client";

import { useState, useTransition } from "react";
import { confirmHandover } from "../../app/m/[token]/actions";
import { type ConfirmResult, HANDOVER_TEXT } from "../../lib/hub/handover";

export function HandoverConfirm({
  token,
  lang,
}: {
  readonly token: string;
  readonly lang: "en" | "ur";
}) {
  const t = HANDOVER_TEXT[lang];
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ConfirmResult | null>(null);
  const [who, setWho] = useState("");

  if (res === "ok" || res === "done")
    return (
      <p className="rx-crates__msg is-ok" role="status">
        {t.done(who)}
      </p>
    );

  return (
    <form
      className="rx-crates__receive"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const name = String(fd.get("name") ?? "");
        setWho(name.trim());
        start(async () =>
          setRes(
            await confirmHandover(
              token,
              String(fd.get("code") ?? ""),
              name,
              String(fd.get("phone") ?? ""),
            ),
          ),
        );
      }}
    >
      {res ? (
        <p className="rx-crates__msg is-bad" role="alert">
          {t.errors[res] ?? t.notFound}
        </p>
      ) : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.name}</span>
        <input
          className="rx-input"
          name="name"
          required
          minLength={2}
          maxLength={80}
          autoComplete="name"
        />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.phone}</span>
        <input className="rx-input rx-ltr" name="phone" inputMode="tel" autoComplete="tel" />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.code}</span>
        <input
          className="rx-input rx-ltr"
          name="code"
          required
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
        />
      </label>
      <button type="submit" className="rx-btn rx-btn--primary rx-btn--lg" disabled={pending}>
        {t.confirm}
      </button>
    </form>
  );
}
