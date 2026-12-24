"use client";

import { riderOnTheWayText, whatsAppLink } from "@raftaar/domain";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { attemptFailed, deliver, type RiderResult, sendOtp } from "../../app/rider/actions";
import { makeEvent, OUTBOX_TEXT } from "../../lib/shared/outbox";
import { enqueue, savePhoto } from "../../lib/shared/outbox-store";
import {
  FAIL_REASONS,
  type FailReason,
  gpsOk,
  mapsLink,
  retryDates,
  type RunParcel,
} from "../../lib/rider/rider";
import { RIDER_TEXT } from "../../lib/rider/rider-text";

import { speak } from "../../lib/shared/voice";
import { Banner } from "../ui/Feedback";
import { PhotoPick } from "../ui/PhotoPick";
import { rs } from "../../lib/shared/format";

type Gps = { lat: number; lng: number; accuracy: number };

/** Shrinks a phone photo to at most 1280 px JPEG so it uploads fast on mobile data. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("photo"))), "image/jpeg", 0.75),
  );
}

function locate(): Promise<Gps> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: Math.max(1, Math.round(p.coords.accuracy)),
        }),
      reject,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    ),
  );
}

function ParcelCard({
  p,
  lang,
  stop,
  riderName,
}: {
  readonly p: RunParcel;
  readonly lang: "en" | "ur";
  readonly stop: number;
  readonly riderName?: string | undefined;
}) {
  const t = RIDER_TEXT[lang];
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "deliver" | "fail">("idle");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [gps, setGps] = useState<Gps | null>(null);
  const [method, setMethod] = useState<"EMAIL_OTP" | "HUB_CALL">(
    p.hasEmail ? "EMAIL_OTP" : "HUB_CALL",
  );
  const [sentTo, setSentTo] = useState("");
  const [otp, setOtp] = useState("");
  // T-542: one tap on a reason saves it; "rescheduled" first shows the days to pick from.
  const [reason, setReason] = useState<FailReason | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(
    null,
  );
  // T-067: read every result aloud when the rider has voice on.
  useEffect(() => {
    if (msg) speak(msg.text, lang);
  }, [msg, lang]);
  const [pending, start] = useTransition();

  const show = (r: RiderResult, okText: string) => {
    if (r.ok) {
      setMsg({ tone: "success", text: okText });
      router.refresh();
    } else setMsg({ tone: "danger", text: t.errors[r.error] });
  };
  const getGps = () =>
    start(async () => {
      try {
        setGps(await locate());
      } catch {
        setMsg({ tone: "danger", text: t.errors.gps });
      }
    });
  const takePhoto = (f: File | undefined) =>
    f &&
    start(async () => {
      try {
        setPhoto(await shrink(f));
      } catch {
        setMsg({ tone: "danger", text: t.errors.photo });
      }
    });
  const code = () =>
    start(async () => {
      const r = await sendOtp(p.awb);
      if (r.ok) setSentTo(r.sentTo ?? "");
      else setMsg({ tone: "danger", text: t.errors[r.error] });
    });
  const save = () =>
    start(async () => {
      if (!photo) return setMsg({ tone: "danger", text: t.errors.photo });
      if (!gpsOk(gps)) return setMsg({ tone: "danger", text: t.errors.gps });
      const f = new FormData();
      f.set("awb", p.awb);
      f.set("parcel", p.parcelId);
      f.set("method", method);
      f.set("lat", String(gps?.lat));
      f.set("lng", String(gps?.lng));
      f.set("accuracy", String(gps?.accuracy));
      f.set("otp", otp);
      f.set("photo", new File([photo], "pod.jpg", { type: "image/jpeg" }));
      // ADR 0020: no signal and the buyer gave the emailed code — keep photo, GPS and code on the
      // phone; the server checks the code when it is sent. Nothing is marked delivered until then.
      const saveOffline = async () => {
        const id = crypto.randomUUID();
        await savePhoto(id, photo);
        await enqueue(
          makeEvent(
            "deliver",
            {
              awb: p.awb,
              parcel: p.parcelId,
              otp,
              photo_key: id,
              cod_minor: p.codMinor,
              lat: gps?.lat ?? null,
              lng: gps?.lng ?? null,
              accuracy_m: gps ? Math.round(gps.accuracy * 10) / 10 : null,
              delivered_at: new Date().toISOString(),
            },
            id,
            new Date(),
          ),
        );
        setMsg({ tone: "info", text: OUTBOX_TEXT[lang].deliveredOffline });
        setMode("idle");
      };
      const canQueue = method === "EMAIL_OTP" && otp.length === 6;
      if (!navigator.onLine && canQueue) return saveOffline();
      // Signal lost mid-way: the server may or may not have saved it. Tapping again is safe —
      // a repeat within 30 minutes returns the same result and changes nothing (T-119).
      let r: RiderResult;
      try {
        r = await deliver(f);
      } catch {
        if (canQueue) return saveOffline();
        r = { ok: false, error: "failed" };
      }
      show(r, t.delivered(p.codMinor ? `${t.collect} ${rs(p.codMinor)}` : t.noCash));
    });
  const fail = (reason: FailReason, retryOn: string | null) =>
    start(async () => {
      let g: Gps | null = null;
      try {
        g = await locate();
      } catch {
        g = null;
      }
      const gp = gpsOk(g) ? g : null;
      // No signal: keep it on the phone; the outbox sends it with the same rules later (T-062).
      const saveOffline = async () => {
        await enqueue(
          makeEvent(
            "attempt_failed",
            {
              awb: p.awb,
              reason,
              retry_on: retryOn,
              lat: gp?.lat ?? null,
              lng: gp?.lng ?? null,
              accuracy_m: gp ? Math.round(gp.accuracy * 10) / 10 : null,
            },
            crypto.randomUUID(),
            new Date(),
          ),
        );
        setMsg({ tone: "info", text: OUTBOX_TEXT[lang].savedOffline });
        setMode("idle");
        setReason(null);
      };
      if (!navigator.onLine) return saveOffline();
      try {
        show(await attemptFailed(p.awb, reason, gp, retryOn), t.failedSaved);
      } catch {
        await saveOffline();
      }
    });

  const wa = whatsAppLink(p.phone, riderOnTheWayText(lang, p.awb, riderName));

  return (
    <article className="rx-card rx-run__card">
      <header className="rx-run__head">
        <span
          className="rx-run__stop"
          aria-label={lang === "ur" ? `اسٹاپ ${stop}` : `Stop ${stop}`}
        >
          {stop}
        </span>
        <strong className="rx-ltr rx-run__awb" dir="ltr">
          {p.awb}
        </strong>
        {p.attempt > 1 ? (
          <span className="rx-chip rx-chip--warning">{t.attempt(p.attempt)}</span>
        ) : null}
      </header>
      <p className="rx-run__name" dir="auto">
        {p.name}
      </p>
      <p dir="auto">
        {p.address}, {p.city}
      </p>
      <p className={`rx-run__cod${p.codMinor ? "" : " is-none"}`}>
        {p.codMinor ? (
          <>
            {t.collect} <span className="rx-ltr">{rs(p.codMinor)}</span>
          </>
        ) : (
          t.noCash
        )}
      </p>
      <div className="rx-run__quick">
        <a className="rx-btn rx-btn--secondary" href={`tel:${p.phone}`}>
          📞 {t.call}
        </a>
        {wa ? (
          <a
            className="rx-btn rx-btn--secondary rx-run__wa"
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
          >
            💬 WhatsApp
          </a>
        ) : null}
        <a
          className="rx-btn rx-btn--secondary"
          href={mapsLink(p.address, p.city)}
          target="_blank"
          rel="noopener noreferrer"
        >
          🗺 {t.map}
        </a>
      </div>

      {msg ? (
        <div aria-live="polite">
          <Banner tone={msg.tone}>{msg.text}</Banner>
        </div>
      ) : null}

      {mode === "idle" ? (
        <div className="rx-run__actions">
          <button
            type="button"
            className="rx-btn rx-btn--primary rx-btn--lg"
            onClick={() => setMode("deliver")}
          >
            ✓ {t.deliver}
          </button>
          <button
            type="button"
            className="rx-btn rx-btn--secondary"
            onClick={() => {
              setReason(null);
              setMode("fail");
            }}
          >
            {t.cannot}
          </button>
        </div>
      ) : null}

      {mode === "deliver" ? (
        <div className="rx-run__flow">
          <div className="rx-run__photo">
            <p className="rx-field__hint" style={{ margin: 0 }}>
              {photo ? `✓ ${t.photoDone}` : t.photo}
            </p>
            <PhotoPick lang={lang} accept="image/*" onPick={takePhoto} primary={!photo} />
          </div>
          <button
            type="button"
            className={`rx-btn ${gpsOk(gps) ? "rx-btn--secondary" : "rx-btn--primary"}`}
            onClick={getGps}
            disabled={pending}
          >
            📍 {gps ? (gpsOk(gps) ? t.gpsDone(gps.accuracy) : t.gpsWeak(gps.accuracy)) : t.gps}
          </button>
          <fieldset className="rx-run__verify">
            <legend>{t.verify}</legend>
            {p.hasEmail ? (
              <div className="rx-plist__slots">
                <label className={`rx-plist__slot${method === "EMAIL_OTP" ? " is-on" : ""}`}>
                  <input
                    type="radio"
                    name={`m-${p.awb}`}
                    checked={method === "EMAIL_OTP"}
                    onChange={() => setMethod("EMAIL_OTP")}
                  />
                  OTP
                </label>
                <label className={`rx-plist__slot${method === "HUB_CALL" ? " is-on" : ""}`}>
                  <input
                    type="radio"
                    name={`m-${p.awb}`}
                    checked={method === "HUB_CALL"}
                    onChange={() => setMethod("HUB_CALL")}
                  />
                  Hub call
                </label>
              </div>
            ) : (
              <p className="rx-field__hint">{t.noEmail}</p>
            )}
            {method === "EMAIL_OTP" ? (
              <>
                <button
                  type="button"
                  className="rx-btn rx-btn--secondary"
                  onClick={code}
                  disabled={pending}
                >
                  {t.sendCode}
                </button>
                {sentTo ? <p className="rx-field__hint">{t.codeSent(sentTo)}</p> : null}
                <input
                  className="rx-input rx-run__otp rx-ltr"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  placeholder="______"
                  aria-label={t.code}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                />
              </>
            ) : (
              <p className="rx-field__hint">
                {p.hubCallOk ? `✓ ${t.hubCallOk}` : t.hubCallAsk}{" "}
                {!p.hubCallOk ? (
                  <button
                    type="button"
                    className="rx-btn rx-btn--secondary rx-btn--sm"
                    onClick={() => router.refresh()}
                  >
                    {t.refresh}
                  </button>
                ) : null}
              </p>
            )}
          </fieldset>
          <div className="rx-run__actions">
            <button
              type="button"
              className="rx-btn rx-btn--primary rx-btn--lg"
              disabled={
                pending ||
                !photo ||
                !gpsOk(gps) ||
                (method === "EMAIL_OTP" ? otp.length !== 6 : !p.hubCallOk)
              }
              onClick={save}
            >
              {pending ? t.working : t.confirm}
            </button>
            <button
              type="button"
              className="rx-btn rx-btn--secondary"
              onClick={() => setMode("idle")}
            >
              {t.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {mode === "fail" ? (
        <div className="rx-run__flow">
          {reason !== "buyer_rescheduled" ? (
            <fieldset className="rx-run__choices">
              <legend className="rx-field__label">{t.reason}</legend>
              {FAIL_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="rx-btn rx-btn--secondary rx-run__choice"
                  disabled={pending}
                  aria-pressed={reason === r}
                  onClick={() => {
                    setReason(r);
                    if (r !== "buyer_rescheduled") fail(r, null);
                  }}
                >
                  {pending && reason === r ? t.working : t.reasons[r]}
                </button>
              ))}
            </fieldset>
          ) : (
            <fieldset className="rx-run__choices">
              <legend className="rx-field__label">{t.retryOn}</legend>
              {retryDates(new Date()).map((d) => (
                <button
                  key={d}
                  type="button"
                  className="rx-btn rx-btn--secondary rx-run__choice"
                  disabled={pending}
                  onClick={() => fail("buyer_rescheduled", d)}
                >
                  {new Date(`${d}T12:00:00Z`).toLocaleDateString(
                    lang === "ur" ? "ur-PK" : "en-PK",
                    {
                      weekday: "long",
                      day: "numeric",
                      month: "short",
                    },
                  )}
                </button>
              ))}
            </fieldset>
          )}
          <div className="rx-run__actions">
            <button
              type="button"
              className="rx-btn rx-btn--secondary"
              onClick={() => {
                if (reason === "buyer_rescheduled") setReason(null);
                else setMode("idle");
              }}
            >
              {t.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Today at a glance (T-514): stops, cash to collect, cash stops. Big numbers for a quick look. */
function RunSummary({
  lang,
  run,
}: {
  readonly lang: "en" | "ur";
  readonly run: readonly RunParcel[];
}) {
  const cash = run.reduce((s, p) => s + p.codMinor, 0);
  const cashStops = run.filter((p) => p.codMinor > 0).length;
  const ur = lang === "ur";
  return (
    <dl className="rx-run__sum">
      <div>
        <dt>{ur ? "اسٹاپ" : "Stops"}</dt>
        <dd className="rx-ltr">{run.length}</dd>
      </div>
      <div className="is-cash">
        <dt>{ur ? "کل وصولی" : "Cash to collect"}</dt>
        <dd className="rx-ltr">{rs(cash)}</dd>
      </div>
      <div>
        <dt>{ur ? "نقد والے اسٹاپ" : "Cash stops"}</dt>
        <dd className="rx-ltr">{cashStops}</dd>
      </div>
    </dl>
  );
}

/** The rider's run (T-112): every parcel out for delivery, with call, map, deliver and could-not-deliver. */
export function RiderRun({
  lang,
  run,
  riderName,
}: {
  readonly lang: "en" | "ur";
  readonly run: readonly RunParcel[];
  readonly riderName?: string | undefined;
}) {
  const t = RIDER_TEXT[lang];
  return run.length === 0 ? (
    <p className="rx-lead">{t.empty}</p>
  ) : (
    <div className="rx-settings">
      <RunSummary lang={lang} run={run} />
      <p className="rx-lead">{t.lead(run.length)}</p>
      {run.map((p, i) => (
        <ParcelCard key={p.awb} p={p} lang={lang} stop={i + 1} riderName={riderName} />
      ))}
    </div>
  );
}
