"use client";

import { useActionState } from "react";
import { type HookState, setWebhook } from "../../app/seller/api/actions";
import { Banner } from "../ui/Feedback";

/** Set the webhook URL and show the signing secret once (T-302 slice 2). */
export function WebhookForm({ seller, url }: { readonly seller: string; readonly url: string }) {
  const [state, action, pending] = useActionState<HookState, FormData>(setWebhook, {
    secret: null,
    error: null,
  });
  return (
    <form action={action} className="rx-card rx-crates__box" style={{ display: "grid", gap: 12 }}>
      <input type="hidden" name="seller" value={seller} />
      <label className="rx-field">
        <span className="rx-field__label">Webhook address (https)</span>
        <input
          className="rx-input rx-ltr"
          name="url"
          type="url"
          required
          maxLength={300}
          defaultValue={url}
          placeholder="https://myshop.pk/raftaar-webhook"
        />
      </label>
      <button className="rx-btn rx-btn--primary" type="submit" disabled={pending}>
        {pending ? "Saving…" : url ? "Save and make a new secret" : "Turn on webhooks"}
      </button>
      {state.error ? <Banner tone="danger">{state.error}</Banner> : null}
      {state.secret ? (
        <Banner tone="success">
          Signing secret — copy it now, it will not be shown again:
          <code
            className="rx-ltr"
            style={{ display: "block", overflowWrap: "anywhere", marginTop: 8 }}
          >
            {state.secret}
          </code>
        </Banner>
      ) : null}
    </form>
  );
}
