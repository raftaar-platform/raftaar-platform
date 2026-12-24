"use client";

import { useActionState } from "react";
import { collectCustomerFee, type FeeState } from "../../app/counter/actions";
import { PayPicker } from "./PayPicker";
import { FEE_TEXT } from "../../lib/public/customer-fee";
import { Banner } from "../ui/Feedback";

/** Take the fee for a home-pickup parcel (T-122) before it is scanned into the hub. */
export function CounterFee({ lang, node }: { readonly lang: "en" | "ur"; readonly node: string }) {
  const t = FEE_TEXT[lang];
  const [state, action, pending] = useActionState<FeeState, FormData>(collectCustomerFee, {
    error: null,
  });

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
        <PayPicker label={t.title} cash={t.cash} refLabel={t.ref} />
        <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
          {pending ? t.working : t.submit}
        </button>
      </form>
    </section>
  );
}
