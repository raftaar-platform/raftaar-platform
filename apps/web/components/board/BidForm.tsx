"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { submitBid } from "../../app/b/[token]/actions";
import { BOARD_TEXT, type BidResult } from "../../lib/hub/load-board";

export function BidForm({
  token,
  load,
  lang,
  hasBid,
}: {
  readonly token: string;
  readonly load: string;
  readonly lang: "en" | "ur";
  readonly hasBid: boolean;
}) {
  const t = BOARD_TEXT[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<BidResult | null>(null);

  return (
    <form
      className="rx-crates__receive"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await submitBid(
            token,
            load,
            String(fd.get("price") ?? ""),
            String(fd.get("eta") ?? ""),
          );
          setRes(r);
          if (r === "ok") router.refresh();
        });
      }}
    >
      {res ? (
        <p
          className={`rx-crates__msg ${res === "ok" ? "is-ok" : "is-bad"}`}
          role={res === "ok" ? "status" : "alert"}
        >
          {res === "ok" ? t.saved : (t.errors[res] ?? t.notFound)}
        </p>
      ) : null}
      <label className="rx-field">
        <span className="rx-field__label">{t.price}</span>
        <input
          className="rx-input rx-ltr"
          name="price"
          inputMode="numeric"
          required
          maxLength={9}
        />
      </label>
      <label className="rx-field">
        <span className="rx-field__label">{t.eta}</span>
        <input className="rx-input rx-ltr" name="eta" type="datetime-local" required />
      </label>
      <button className="rx-btn rx-btn--primary" type="submit" disabled={pending}>
        {hasBid ? t.update : t.bid}
      </button>
    </form>
  );
}
