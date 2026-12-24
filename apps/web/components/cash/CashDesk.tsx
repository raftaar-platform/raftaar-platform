"use client";

import { useActionState } from "react";
import { bankDeposit, type CashState, closeDay } from "../../app/cash/actions";
import { CASH_TEXT } from "../../lib/hub/cash-desk";
import { Banner } from "../ui/Feedback";
import { PhotoPick } from "../ui/PhotoPick";
import { rs } from "../../lib/shared/format";

const START: CashState = { failure: null, saved: false };

/** Close-day and bank-deposit forms for one outlet or hub (T-143 step 5). */
export function CashDesk({
  lang,
  node,
  closed,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly closed: boolean;
}) {
  const t = CASH_TEXT[lang];
  const [closeState, closeAction, closing] = useActionState(closeDay, START);
  const [depState, depAction, depositing] = useActionState(bankDeposit, START);

  return (
    <>
      {closed ? null : (
        <section className="rx-card" aria-labelledby="close-h" style={{ marginTop: 16 }}>
          <h2 id="close-h" className="rx-h3" style={{ marginTop: 0 }}>
            {t.closeTitle}
          </h2>
          <p className="rx-field__hint">{t.closeHint}</p>
          {closeState.failure ? (
            <Banner tone="danger">
              {t.errors[closeState.failure.error]}
              {closeState.failure.shortMinor
                ? ` ${t.shortBy}: ${rs(closeState.failure.shortMinor)}`
                : ""}
            </Banner>
          ) : null}
          <form action={closeAction} className="rx-kyc__form">
            <input type="hidden" name="node" value={node} />
            <label className="rx-field">
              <span className="rx-field__label">{t.counted}</span>
              <input
                name="counted"
                className="rx-input rx-ltr"
                dir="ltr"
                inputMode="numeric"
                pattern="[0-9,]*"
                required
                autoComplete="off"
              />
            </label>
            <label className="rx-field">
              <span className="rx-field__label">{t.note}</span>
              <input name="note" className="rx-input" maxLength={300} autoComplete="off" />
            </label>
            <button className="rx-btn rx-btn--primary" type="submit" disabled={closing}>
              {closing ? t.working : t.closeSubmit}
            </button>
          </form>
        </section>
      )}

      <section className="rx-card" aria-labelledby="dep-h" style={{ marginTop: 16 }}>
        <h2 id="dep-h" className="rx-h3" style={{ marginTop: 0 }}>
          {t.depositTitle}
        </h2>
        <p className="rx-field__hint">{t.depositHint}</p>
        {depState.failure ? (
          <Banner tone="danger">{t.errors[depState.failure.error]}</Banner>
        ) : null}
        {depState.saved ? <Banner tone="success">{t.saved}</Banner> : null}
        <form action={depAction} className="rx-kyc__form">
          <input type="hidden" name="node" value={node} />
          <label className="rx-field">
            <span className="rx-field__label">{t.amount}</span>
            <input
              name="amount"
              className="rx-input rx-ltr"
              dir="ltr"
              inputMode="numeric"
              pattern="[0-9,]*"
              required
              autoComplete="off"
            />
          </label>
          <label className="rx-field">
            <span className="rx-field__label">{t.slip}</span>
            <input
              name="slip"
              className="rx-input rx-ltr"
              dir="ltr"
              required
              maxLength={60}
              autoComplete="off"
            />
          </label>
          <div className="rx-field">
            <span className="rx-field__label">{t.slipPhoto}</span>
            <PhotoPick lang={lang} name="slip_photo" accept="image/jpeg,image/png" />
          </div>
          <button className="rx-btn rx-btn--primary" type="submit" disabled={depositing}>
            {depositing ? t.working : t.depositSubmit}
          </button>
        </form>
      </section>
    </>
  );
}
