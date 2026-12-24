"use client";

import { useState, useTransition } from "react";
import { acceptOffer } from "../../app/carrier/actions";
import { type CarrierOffer, OFFER_TEXT } from "../../lib/carrier/route-offers";
import { routeText } from "../../lib/public/carrier-apply";

export function CarrierOffers({
  lang,
  open,
}: {
  readonly lang: "en" | "ur";
  readonly open: readonly CarrierOffer[];
}) {
  const t = OFFER_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  return (
    <>
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}
      {open.length === 0 ? <p className="rx-muted">{t.none}</p> : null}
      {open.map((o) => (
        <div key={o.id} className="rx-card" style={{ padding: 16, marginTop: 12 }}>
          <p style={{ margin: 0 }}>
            <strong>{routeText(lang, o.origin_city, o.destination_city)}</strong>
            <br />
            <span className="rx-ltr">{o.travel_date}</span> · {o.on_my_day ? t.myDay : t.notMyDay}
            <br />
            {o.bag_count} {t.bagCount} · <span className="rx-ltr">≤ {o.max_weight_kg} kg</span> ·{" "}
            <span className="rx-ltr">{o.code}</span>
          </p>
          <button
            type="button"
            className="rx-btn rx-btn--primary"
            style={{ minHeight: 48, marginTop: 12, width: "100%" }}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await acceptOffer(o.id);
                setMsg(
                  r.ok
                    ? { tone: "ok", text: t.accepted }
                    : { tone: "bad", text: t.errors[r.error] },
                );
              })
            }
          >
            {t.accept}
          </button>
        </div>
      ))}
    </>
  );
}
