"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { delivered, pickedUp, respondOffer } from "../../app/rider/local/actions";

import {
  type LocalJob,
  type LocalOffer,
  mapsLink,
  RIDER_LOCAL_TEXT,
} from "../../lib/public/local-jobs";
import { Banner } from "../ui/Feedback";
import { rs } from "../../lib/shared/format";

function here(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
    );
  });
}

/** Rider: on-demand shop jobs — offers with a countdown, then pick up and deliver with the buyer's code. */
export function RiderLocal({
  lang,
  offers,
  job,
}: {
  readonly lang: "en" | "ur";
  readonly offers: readonly LocalOffer[];
  readonly job: LocalJob | null;
}) {
  const t = RIDER_LOCAL_TEXT[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const a = setInterval(() => setNow(Date.now()), 1000);
    const b = setInterval(() => router.refresh(), 10_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [router]);
  const show = (r: string) => setMsg(t.results[r] ?? t.results.failed ?? "");

  return (
    <div>
      {msg ? <Banner tone={msg === t.results.ok ? "success" : "danger"}>{msg}</Banner> : null}
      {job ? (
        <section className="rx-card">
          <h2 className="rx-h3" style={{ marginTop: 0 }}>
            {t.current} <span className="rx-ltr">{job.ref}</span>
          </h2>
          <p>
            {t.from}: {job.pickup}{" "}
            <a
              href={mapsLink(job.pickupLat, job.pickupLng)}
              target="_blank"
              rel="noopener noreferrer"
            >
              🗺
            </a>
          </p>
          <p>
            {t.to}: {job.drop} · {job.receiver} ·{" "}
            <a className="rx-ltr" href={`tel:${job.phone}`}>
              {job.phone}
            </a>{" "}
            <a href={mapsLink(job.dropLat, job.dropLng)} target="_blank" rel="noopener noreferrer">
              🗺
            </a>
          </p>
          <p>{t.earn(rs(job.earningMinor))}</p>
          {job.status === "ASSIGNED" ? (
            <button
              type="button"
              className="rx-btn rx-btn--primary"
              disabled={pending}
              onClick={() => start(async () => show(await pickedUp(job.id)))}
            >
              {t.pickedUp}
            </button>
          ) : (
            <form
              className="rx-crates__receive"
              onSubmit={(e) => {
                e.preventDefault();
                const code = String(new FormData(e.currentTarget).get("code") ?? "");
                start(async () => {
                  const g = await here();
                  show(await delivered(job.id, code, g?.lat ?? null, g?.lng ?? null));
                });
              }}
            >
              <label className="rx-field">
                <span className="rx-field__label">{t.code}</span>
                <input
                  className="rx-input rx-ltr"
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  required
                />
              </label>
              <button type="submit" className="rx-btn rx-btn--primary" disabled={pending}>
                {t.deliver}
              </button>
            </form>
          )}
        </section>
      ) : null}
      {!job && offers.length === 0 ? <p className="rx-field__hint">{t.none}</p> : null}
      {offers.map((o) => {
        const left = Math.max(0, Math.round((Date.parse(o.expiresAt) - now) / 1000));
        return (
          <section key={o.id} className="rx-card" style={{ marginTop: 12 }}>
            <h2 className="rx-h3" style={{ marginTop: 0 }}>
              {t.offers} · <span className="rx-ltr">{left}s</span>
            </h2>
            <p>
              {t.from}: {o.pickup} ({(o.distanceM / 1000).toFixed(1)} km)
            </p>
            <p>
              {t.to}: {o.drop} ({(o.tripM / 1000).toFixed(1)} km)
            </p>
            <p>
              <strong>{t.earn(rs(o.earningMinor))}</strong>
            </p>
            <button
              type="button"
              className="rx-btn rx-btn--primary"
              disabled={pending || left === 0}
              onClick={() => start(async () => show(await respondOffer(o.id, true)))}
            >
              {t.accept}
            </button>{" "}
            <button
              type="button"
              className="rx-btn rx-btn--secondary"
              disabled={pending || left === 0}
              onClick={() => start(async () => show(await respondOffer(o.id, false)))}
            >
              {t.decline}
            </button>
          </section>
        );
      })}
    </div>
  );
}
