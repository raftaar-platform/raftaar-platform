"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { type BuyerResult, cancelOrder, confirmOrder } from "../../app/c/[token]/actions";
import {
  type BuyerView,
  CANCEL_REASONS,
  type CancelReason,
  type Pin,
  pinOk,
  rupees,
} from "../../lib/public/buyer-link";
import { BUYER_TEXT } from "../../lib/public/buyer-link-text";
import { Banner } from "../ui/Feedback";

type PinState =
  | { readonly kind: "none" }
  | { readonly kind: "ok" | "weak"; readonly pin: Pin }
  | { readonly kind: "denied" };

export function BuyerLink({
  lang,
  token,
  view,
}: {
  readonly lang: "en" | "ur";
  readonly token: string;
  readonly view: BuyerView;
}) {
  const t = BUYER_TEXT[lang];
  const [pending, start] = useTransition();
  const [pin, setPin] = useState<PinState>({ kind: "none" });
  const [confirmed, setConfirmed] = useState(view.confirmed);
  const [cancelled, setCancelled] = useState(view.stage === "cancelled");
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const show = (r: BuyerResult, okText: string) =>
    setMsg(r.ok ? { tone: "success", text: okText } : { tone: "danger", text: t.errors[r.error] });

  const locate = () => {
    if (!("geolocation" in navigator)) return setPin({ kind: "denied" });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const got = {
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: Math.round(p.coords.accuracy),
        };
        setPin({ kind: pinOk(got) ? "ok" : "weak", pin: got });
      },
      () => setPin({ kind: "denied" }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const confirm = (form: FormData) =>
    start(async () => {
      const r = await confirmOrder(form);
      if (r.ok) setConfirmed(true);
      show(r, pin.kind === "ok" ? `${t.saved} ${t.savedPin}` : t.saved);
    });

  const cancel = (form: FormData) =>
    start(async () => {
      const r = await cancelOrder(form);
      if (r.ok) setCancelled(true);
      setSure(false);
      show(r, t.cancelled);
    });

  const open = !cancelled && view.canChange;

  return (
    <div className="rx-buyer__stack">
      <section className="rx-card" aria-labelledby="parcel-h">
        <p className="rx-ltr" dir="ltr" style={{ fontWeight: 700 }}>
          {view.awb}
        </p>
        <h2 id="parcel-h" className="rx-h3" dir="auto">
          {t.from(view.shop)}
        </h2>
        <p className="rx-buyer__stage">{cancelled ? t.stage.cancelled : t.stage[view.stage]}</p>
        <dl className="rx-buyer__facts">
          <dt>{t.deliverTo}</dt>
          <dd dir="auto">
            {view.name}
            <br />
            {view.address}, {view.city}
          </dd>
          <dt>{view.codMinor > 0 ? t.pay : t.nothing}</dt>
          {view.codMinor > 0 ? (
            <dd className="rx-ltr" dir="ltr">
              {rupees(view.codMinor)}
            </dd>
          ) : (
            <dd>—</dd>
          )}
        </dl>
        <Link href={`/track?awb=${view.awb}&lang=${lang}`} className="rx-link">
          {t.track}
        </Link>
      </section>

      {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

      {open ? (
        <section className="rx-card" aria-labelledby="confirm-h">
          <h2 id="confirm-h" className="rx-h3" style={{ marginTop: 0 }}>
            {t.confirmTitle}
          </h2>
          {confirmed ? (
            <p className="rx-buyer__done">✓ {t.done}</p>
          ) : (
            <p className="rx-field__hint">{t.confirmHint}</p>
          )}
          <form action={confirm} className="rx-kyc__form">
            <input type="hidden" name="token" value={token} />
            {pin.kind === "ok" ? (
              <>
                <input type="hidden" name="lat" value={pin.pin.lat} />
                <input type="hidden" name="lng" value={pin.pin.lng} />
                <input type="hidden" name="accuracy" value={pin.pin.accuracy} />
              </>
            ) : null}
            <button
              type="button"
              className="rx-btn rx-btn--secondary"
              onClick={locate}
              disabled={pending}
            >
              📍 {t.pinBtn}
            </button>
            {pin.kind === "ok" ? (
              <p className="rx-field__hint">{t.pinOk(pin.pin.accuracy)}</p>
            ) : null}
            {pin.kind === "weak" ? (
              <p className="rx-field__hint">{t.pinWeak(pin.pin.accuracy)}</p>
            ) : null}
            {pin.kind === "denied" ? <p className="rx-field__hint">{t.pinDenied}</p> : null}
            {view.pin && pin.kind === "none" ? (
              <p className="rx-field__hint">{t.savedPin}</p>
            ) : null}
            <label className="rx-field">
              <span className="rx-field__label">{t.landmark}</span>
              <input
                name="landmark"
                className="rx-input"
                dir="auto"
                maxLength={200}
                placeholder={t.landmarkPh}
                defaultValue={view.landmark ?? ""}
              />
            </label>
            <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
              {confirmed ? t.update : t.confirm}
            </button>
          </form>
        </section>
      ) : null}

      {!cancelled && view.canCancel ? (
        <section className="rx-card" aria-labelledby="cancel-h">
          <h2 id="cancel-h" className="rx-h3" style={{ marginTop: 0 }}>
            {t.cancelTitle}
          </h2>
          <p className="rx-field__hint">{t.cancelHint}</p>
          <form action={cancel} className="rx-kyc__form">
            <input type="hidden" name="token" value={token} />
            <div role="radiogroup" aria-label={t.cancelTitle} className="rx-buyer__reasons">
              {CANCEL_REASONS.map((r) => (
                <label key={r} className="rx-plist__slot">
                  <input
                    type="radio"
                    name="reason"
                    value={r}
                    checked={reason === r}
                    onChange={() => setReason(r)}
                  />{" "}
                  {t.reasons[r]}
                </label>
              ))}
            </div>
            {sure ? (
              <>
                <p className="rx-buyer__warn">{t.cancelSure}</p>
                <div className="rx-buyer__row">
                  <button
                    type="submit"
                    className="rx-btn rx-btn--danger"
                    disabled={pending || !reason}
                  >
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
                disabled={pending || !reason}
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
