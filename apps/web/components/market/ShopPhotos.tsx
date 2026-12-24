"use client";

import { useState } from "react";
import { uploadShopPhoto } from "../../app/dukaan/market-actions";
import { SHOP_TEXT, type ShopLang } from "../../lib/market/shop-text";

/** Shrinks a phone photo to at most 1280 px JPEG so it uploads fast on mobile data. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("photo"))), "image/jpeg", 0.78),
  );
}

export interface ShopPhoto {
  readonly path: string;
  readonly url: string;
}

/**
 * T-568: camera or gallery, shrink, upload at once, and keep the stored paths in hidden inputs
 * named `name` so the surrounding form sends them. Up to `max` photos.
 */
export function ShopPhotos({
  lang,
  name,
  max,
  initial,
  shopName,
}: {
  readonly lang: ShopLang;
  readonly name: string;
  readonly max: number;
  readonly initial: readonly ShopPhoto[];
  /** Used to open the shop on the first upload when the shopkeeper has none yet. */
  readonly shopName?: () => string;
}) {
  const t = SHOP_TEXT[lang];
  const [photos, setPhotos] = useState<ShopPhoto[]>([...initial]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const add = async (file: File | undefined) => {
    if (!file || photos.length >= max) return;
    setBusy(true);
    setErr(null);
    let blob: Blob = file;
    try {
      blob = await shrink(file);
    } catch {
      // keep the original; the server checks size and type
    }
    const fd = new FormData();
    fd.set("photo", new File([blob], "photo.jpg", { type: blob.type || "image/jpeg" }));
    fd.set("shop_name", shopName?.() ?? "");
    const r = await uploadShopPhoto(fd);
    setBusy(false);
    if (!r.ok) {
      setErr(r.error === "no_shop" ? t.errors.name : t.errors.upload);
      return;
    }
    setPhotos((p) => [...p, { path: r.path, url: URL.createObjectURL(blob) }].slice(0, max));
  };

  const pickInput = (camera: boolean) => (
    <input
      type="file"
      accept="image/jpeg,image/png"
      capture={camera ? "environment" : undefined}
      className="rx-sr-only"
      disabled={busy}
      onChange={(e) => {
        void add(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  return (
    <div className="rx-shopphotos">
      {photos.length > 0 ? (
        <ul className="rx-shopphotos__list">
          {photos.map((p, i) => (
            <li key={p.path}>
              <img src={p.url} alt="" width={96} height={96} />
              <input type="hidden" name={name} value={p.path} />
              <button
                type="button"
                className="rx-shopphotos__x"
                aria-label={`${t.removePhoto} ${i + 1}`}
                onClick={() => setPhotos((all) => all.filter((x) => x.path !== p.path))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {photos.length < max ? (
        <div className="rx-shopphotos__pick">
          <label className="rx-btn rx-btn--primary">
            📷 {lang === "ur" ? "تصویر کھینچیں" : "Take photo"}
            {pickInput(true)}
          </label>
          <label className="rx-btn rx-btn--secondary">
            🖼️ {lang === "ur" ? "گیلری سے" : "From gallery"}
            {pickInput(false)}
          </label>
        </div>
      ) : null}
      {busy ? (
        <p className="rx-field__hint" role="status">
          {t.uploading}
        </p>
      ) : null}
      {err ? (
        <p className="rx-field__error" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
