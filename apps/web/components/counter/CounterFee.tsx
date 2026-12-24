"use client";

import { useActionState, useState } from "react";
import { collectCustomerFee, type FeeState } from "../../app/counter/actions";
import { WALLET_PROVIDERS } from "../../lib/counter/counter-booking";
import { FEE_TEXT } from "../../lib/public/customer-fee";
import { Banner } from "../ui/Feedback";

/** Take the fee for a home-pickup parcel (T-122) before it is scanned into the hub. */
export function CounterFee({ lang, node }: { readonly lang: "en" | "ur"; readonly node: string }) {
  const t = FEE_TEXT[lang];
  const [state, action, pending] = useActionState<FeeState, FormData>(collectCustomerFee, {
    error: null,
  });
  const [method, setMethod] = useState<"cash" | "wallet">("cash");

  return (
    <section className="rx-card" aria-labelledby="fee-h" style={{ marginTop: 16 }}>
      <h2 id="fee-h" className="rx-h3" style={{ marginTop: 0 }}>
        {t.title}
      </h2>
      <p className="rx-field__hint">{t.hint}</p>
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}
      <form action={action} className="rx-kyc__form">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="node" value={node} />
        <input
          name="awb"
          className="rx-input rx-ltr"
          dir="ltr"
          placeholder="REPK4829135708"
          aria-label={t.awb}
          required
          maxLength={20}
          autoComplete="off"
        />
        <div className="rx-plist__slots" role="radiogroup" aria-label={t.title}>
          <label className="rx-plist__slot">
            <input
              type="radio"
              name="method"
              value="cash"
              checked={method === "cash"}
              onChange={() => setMethod("cash")}
            />{" "}
            {t.cash}
          </label>
          <label className="rx-plist__slot">
            <input
              type="radio"
              name="method"
              value="wallet"
              checked={method === "wallet"}
              onChange={() => setMethod("wallet")}
            />{" "}
            {t.wallet}
          </label>
        </div>
        {method === "wallet" ? (
          <>
            <select
              name="provider"
              className="rx-input"
              aria-label={t.provider}
              required
              defaultValue="jazzcash"
            >
              {WALLET_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {p === "jazzcash" ? "JazzCash" : "Easypaisa"}
                </option>
              ))}
            </select>
            <input
              name="ref"
              className="rx-input rx-ltr"
              dir="ltr"
              placeholder={t.ref}
              aria-label={t.ref}
              required
              maxLength={40}
            />
          </>
        ) : null}
        <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
          {pending ? t.working : t.submit}
        </button>
      </form>
    </section>
  );
}
