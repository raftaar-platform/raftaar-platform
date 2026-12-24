"use client";

import { useState } from "react";
import {
  PAY_CHOICES,
  type PayChoice,
  WALLET_LABEL,
  needsRef,
  payFields,
} from "../../lib/counter/counter-booking";

/**
 * One-step payment on the counter (T-551): cash is the default; each wallet is its own big button,
 * and the transaction ID field shows only when the chosen wallet needs it. Posts the same
 * `method`, `provider` and `ref` fields the existing counter actions validate.
 */
export function PayPicker({
  label,
  cash,
  refLabel,
  refHint,
}: {
  readonly label: string;
  readonly cash: string;
  readonly refLabel: string;
  readonly refHint?: string;
}) {
  const [choice, setChoice] = useState<PayChoice>("cash");
  const f = payFields(choice);
  return (
    <div className="rx-pay">
      <input type="hidden" name="method" value={f.method} />
      {f.provider ? <input type="hidden" name="provider" value={f.provider} /> : null}
      <div className="rx-pay__choices" role="radiogroup" aria-label={label}>
        {PAY_CHOICES.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={choice === c}
            className={`rx-pay__choice${choice === c ? " is-on" : ""}`}
            onClick={() => setChoice(c)}
          >
            <span dir={c === "cash" ? undefined : "ltr"}>
              {c === "cash" ? cash : WALLET_LABEL[c]}
            </span>
          </button>
        ))}
      </div>
      {needsRef(choice) ? (
        <>
          <input
            key={choice}
            name="ref"
            className="rx-input rx-ltr"
            dir="ltr"
            placeholder={refLabel}
            aria-label={`${refLabel} (${f.provider ? WALLET_LABEL[f.provider] : ""})`}
            required
            maxLength={40}
            autoComplete="off"
            autoFocus
          />
          {refHint ? <p className="rx-field__hint">{refHint}</p> : null}
        </>
      ) : null}
    </div>
  );
}
