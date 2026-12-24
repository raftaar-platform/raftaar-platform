"use client";

import { useRef, useState, useTransition } from "react";
import {
  completePickup,
  type PickupResult,
  pickupFailed,
  pickupScan,
} from "../../app/rider/actions";
import { makeEvent } from "../../lib/shared/outbox";
import { enqueue } from "../../lib/shared/outbox-store";
import { gpsOk, mapsLink } from "../../lib/rider/rider";
import {
  cleanScan,
  PICKUP_FAIL_REASONS,
  PICKUP_TEXT,
  type Pickup,
  type PickupFailReason,
} from "../../lib/rider/rider-pickup";
import { Banner } from "../ui/Feedback";

type Gps = { lat: number; lng: number; accuracy: number };

function locate(): Promise<Gps | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: Math.max(1, Math.round(p.coords.accuracy)),
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  });
}

const gpsPayload = (g: Gps | null) => ({
  lat: g?.lat ?? null,
  lng: g?.lng ?? null,
  accuracy_m: g ? Math.round(g.accuracy * 10) / 10 : null,
});

/** Finger signature on a canvas; exported as PNG. */
function SignaturePad({
  onChange,
  clearLabel,
}: {
  readonly onChange: (signed: boolean) => void;
  readonly clearLabel: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * c.width) / r.width,
      y: ((e.clientY - r.top) * c.height) / r.height,
    };
  };
  return (
    <div>
      <canvas
        ref={ref}
        width={600}
        height={220}
        className="rx-signature"
        style={{
          width: "100%",
          height: 160,
          border: "1px solid var(--rx-border, #ccc)",
          borderRadius: 8,
          touchAction: "none",
          background: "#fff",
        }}
        aria-label="signature"
        onPointerDown={(e) => {
          const ctx = e.currentTarget.getContext("2d");
          if (!ctx) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          const p = point(e);
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.strokeStyle = "#111";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext("2d");
          const p = point(e);
          ctx?.lineTo(p.x, p.y);
          ctx?.stroke();
        }}
        onPointerUp={() => {
          if (drawing.current) onChange(true);
          drawing.current = false;
        }}
      />
      <button
        type="button"
        className="rx-btn rx-btn--secondary"
        style={{ marginTop: 8 }}
        onClick={() => {
          const c = ref.current;
          c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
          onChange(false);
        }}
      >
        {clearLabel}
      </button>
    </div>
  );
}

function PickupCard({ lang, p }: { readonly lang: "en" | "ur"; readonly p: Pickup }) {
  const t = PICKUP_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(
    null,
  );
  const [scan, setScan] = useState("");
  const [local, setLocal] = useState<ReadonlySet<string>>(new Set());
  const [signed, setSigned] = useState(false);
  const [signer, setSigner] = useState("");
  const [reason, setReason] = useState<PickupFailReason>("seller_closed");
  const formRef = useRef<HTMLFormElement | null>(null);
  const picked = p.parcels.filter((x) => x.picked || local.has(x.awb)).length;

  const show = (r: PickupResult, ok: string) =>
    setMsg(r.ok ? { tone: "success", text: ok } : { tone: "danger", text: t.errors[r.error] });

  const doScan = () =>
    start(async () => {
      const awb = cleanScan(scan);
      if (!awb || !p.parcels.some((x) => x.awb === awb)) {
        setMsg({ tone: "danger", text: t.errors.not_in_pickup });
        return;
      }
      const g = await locate();
      const gp = gpsOk(g) ? g : null;
      const offline = async () => {
        await enqueue(
          makeEvent(
            "pickup_scan",
            { pickup: p.id, awb, ...gpsPayload(gp) },
            crypto.randomUUID(),
            new Date(),
          ),
        );
        setLocal((s) => new Set(s).add(awb));
        setMsg({ tone: "info", text: t.savedOffline });
      };
      setScan("");
      if (!navigator.onLine) return offline();
      try {
        const r = await pickupScan(p.id, awb, gp);
        if (r.ok) setLocal((s) => new Set(s).add(awb));
        show(r, t.scanned(picked + (r.ok && !local.has(awb) ? 1 : 0), p.parcels.length));
      } catch {
        await offline();
      }
    });

  const doFail = () =>
    start(async () => {
      const g = await locate();
      const gp = gpsOk(g) ? g : null;
      const offline = async () => {
        await enqueue(
          makeEvent(
            "pickup_failed",
            { pickup: p.id, reason, ...gpsPayload(gp) },
            crypto.randomUUID(),
            new Date(),
          ),
        );
        setMsg({ tone: "info", text: t.savedOffline });
      };
      if (!navigator.onLine) return offline();
      try {
        show(await pickupFailed(p.id, reason, gp), t.failedSaved);
      } catch {
        await offline();
      }
    });

  const doComplete = () =>
    start(async () => {
      if (!navigator.onLine) {
        setMsg({ tone: "danger", text: t.needOnline });
        return;
      }
      const canvas = formRef.current?.querySelector("canvas");
      const blob = await new Promise<Blob | null>((res) =>
        canvas ? canvas.toBlob(res, "image/png") : res(null),
      );
      if (!blob || !signed) {
        setMsg({ tone: "danger", text: t.errors.signature });
        return;
      }
      const g = await locate();
      const fd = new FormData();
      fd.set("pickup", p.id);
      fd.set("signer", signer);
      fd.set("signature", new File([blob], "signature.png", { type: "image/png" }));
      if (g) {
        fd.set("lat", String(g.lat));
        fd.set("lng", String(g.lng));
        fd.set("accuracy", String(g.accuracy));
      }
      try {
        show(await completePickup(fd), t.done);
      } catch {
        setMsg({ tone: "danger", text: t.needOnline });
      }
    });

  return (
    <article className="rx-card rx-run__card">
      <header className="rx-run__head">
        <strong>{p.seller}</strong>{" "}
        <span className="rx-ltr" dir="ltr">
          {p.ref}
        </span>{" "}
        · {t.slots[p.slot]} ·{" "}
        <span className="rx-ltr" dir="ltr">
          {p.date}
        </span>
      </header>
      <p>{p.address}</p>
      {p.note ? <p className="rx-field__hint">{p.note}</p> : null}
      <p style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {p.phone ? (
          <a className="rx-btn rx-btn--secondary" href={`tel:${p.phone}`}>
            {t.call}
          </a>
        ) : null}
        <a
          className="rx-btn rx-btn--secondary"
          href={mapsLink(p.address, p.seller)}
          target="_blank"
          rel="noreferrer"
        >
          {t.map}
        </a>
      </p>
      {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

      <p>
        <strong>{t.scanned(picked, p.parcels.length)}</strong>
      </p>
      <ul className="rx-plist" style={{ listStyle: "none", padding: 0 }}>
        {p.parcels.map((x) => (
          <li key={x.awb} className="rx-ltr" dir="ltr">
            {x.picked || local.has(x.awb) ? "✓" : "○"} {x.awb}
          </li>
        ))}
      </ul>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="rx-input rx-ltr"
          dir="ltr"
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              doScan();
            }
          }}
          placeholder="REPK4829135708"
          aria-label={t.scanLabel}
          autoComplete="off"
          inputMode="text"
          maxLength={20}
        />
        <button
          type="button"
          className="rx-btn rx-btn--primary"
          onClick={doScan}
          disabled={pending || !scan}
        >
          {t.scan}
        </button>
      </div>

      <form ref={formRef} onSubmit={(e) => e.preventDefault()} style={{ marginTop: 16 }}>
        <h3 className="rx-h3">{t.signTitle}</h3>
        <p className="rx-field__hint">{t.signHint}</p>
        <SignaturePad onChange={setSigned} clearLabel={t.clear} />
        <label className="rx-field" style={{ marginTop: 8 }}>
          <span className="rx-field__label">{t.signer}</span>
          <input
            className="rx-input"
            value={signer}
            onChange={(e) => setSigner(e.target.value)}
            maxLength={80}
          />
        </label>
        {picked < p.parcels.length ? <p className="rx-field__hint">{t.notAllWarning}</p> : null}
        <button
          type="button"
          className="rx-btn rx-btn--primary"
          onClick={doComplete}
          disabled={pending || picked === 0 || !signed || signer.trim().length < 2}
        >
          {pending ? t.working : t.complete}
        </button>
      </form>

      {picked === 0 ? (
        <details style={{ marginTop: 16 }}>
          <summary>{t.cantPick}</summary>
          <label className="rx-field">
            <span className="rx-field__label">{t.reasonLabel}</span>
            <select
              className="rx-input"
              value={reason}
              onChange={(e) => setReason(e.target.value as PickupFailReason)}
            >
              {PICKUP_FAIL_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t.reasons[r]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="rx-btn rx-btn--secondary"
            onClick={doFail}
            disabled={pending}
          >
            {pending ? t.working : t.saveFailed}
          </button>
        </details>
      ) : null}
    </article>
  );
}

/** The rider's seller pickups (T-063): scan, sign, or record why nothing could be collected. */
export function RiderPickups({
  lang,
  pickups,
}: {
  readonly lang: "en" | "ur";
  readonly pickups: readonly Pickup[];
}) {
  const t = PICKUP_TEXT[lang];
  if (pickups.length === 0) return null;
  return (
    <section aria-labelledby="pickups-h" style={{ marginBottom: 24 }}>
      <h2 id="pickups-h" className="rx-h3">
        {t.title} ({pickups.length})
      </h2>
      {pickups.map((p) => (
        <PickupCard key={p.id} lang={lang} p={p} />
      ))}
    </section>
  );
}
