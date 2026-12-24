"use client";

import { useActionState } from "react";
import { createKey, type KeyState } from "../../app/seller/api/actions";
import { Banner } from "../ui/Feedback";

/** Make an API key and show it once (T-302). */
export function ApiKeyForm({ seller }: { readonly seller: string }) {
  const [state, action, pending] = useActionState<KeyState, FormData>(createKey, {
    key: null,
    error: null,
  });
  return (
    <form action={action} className="rx-card rx-crates__box" style={{ display: "grid", gap: 12 }}>
      <input type="hidden" name="seller" value={seller} />
      <label className="rx-field">
        <span className="rx-field__label">Key name</span>
        <input
          className="rx-input"
          name="name"
          required
          minLength={2}
          maxLength={60}
          placeholder="My website"
        />
      </label>
      <button className="rx-btn rx-btn--primary" type="submit" disabled={pending}>
        {pending ? "Making…" : "Make a key"}
      </button>
      {state.error ? <Banner tone="danger">{state.error}</Banner> : null}
      {state.key ? (
        <Banner tone="success">
          Copy this key now — it will not be shown again. Keep it on your server, never in a web
          page or app.
          <code
            className="rx-ltr"
            style={{ display: "block", overflowWrap: "anywhere", marginTop: 8 }}
          >
            {state.key}
          </code>
        </Banner>
      ) : null}
    </form>
  );
}
