"use client";

import { useState, useTransition } from "react";
import { addHubPhoto } from "../../app/hub/photo-actions";
import { HUB_PHOTO_TEXT, type HubPhoto, type HubPhotoSubject } from "../../lib/hub/hub-photos";
import { PhotoPick } from "../ui/PhotoPick";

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

/** Thumbnails that open full size in a new tab. */
export function HubPhotoStrip({
  lang,
  photos,
}: {
  readonly lang: "en" | "ur";
  readonly photos: readonly HubPhoto[];
}) {
  if (photos.length === 0) return null;
  const t = HUB_PHOTO_TEXT[lang];
  return (
    <ul className="rx-hubphotos" aria-label={t.photos}>
      {photos.map((p, i) => (
        <li key={p.id}>
          <a href={p.url} target="_blank" rel="noreferrer">
            <img src={p.url} alt={`${t.photos} ${i + 1}`} width={72} height={72} loading="lazy" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Two taps: camera (or gallery), then it uploads by itself. */
export function HubPhotoAttach({
  lang,
  node,
  subject,
  refId,
  photos,
}: {
  readonly lang: "en" | "ur";
  readonly node: string;
  readonly subject: HubPhotoSubject;
  readonly refId: string;
  readonly photos: readonly HubPhoto[];
}) {
  const t = HUB_PHOTO_TEXT[lang];
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const full = photos.length >= 5;

  const send = (file: File | undefined) => {
    if (!file) return;
    start(async () => {
      setMsg({ tone: "ok", text: t.saving });
      let blob: Blob = file;
      try {
        blob = await shrink(file);
      } catch {
        // keep the original; the server checks size and type
      }
      const fd = new FormData();
      fd.set("node", node);
      fd.set("subject", subject);
      fd.set("ref", refId);
      fd.set("photo", new File([blob], "photo.jpg", { type: blob.type || "image/jpeg" }));
      const r = await addHubPhoto(fd);
      setMsg(r.ok ? { tone: "ok", text: t.saved } : { tone: "bad", text: t.errors[r.error] });
    });
  };

  return (
    <div className="rx-hubphoto">
      <HubPhotoStrip lang={lang} photos={photos} />
      {full ? (
        <p className="rx-field__hint">{t.errors.too_many}</p>
      ) : (
        <fieldset disabled={pending} className="rx-hubphoto__pick">
          <legend className="rx-field__label">{t.add}</legend>
          <PhotoPick lang={lang} accept="image/jpeg,image/png" primary={false} onPick={send} />
          <p className="rx-field__hint">{t.max}</p>
        </fieldset>
      )}
      {msg ? (
        <p className={`rx-crates__msg is-${msg.tone}`} role="status">
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
