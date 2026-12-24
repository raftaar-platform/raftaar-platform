"use client";

import { useActionState, useState } from "react";
import { type ApplyState, uploadRiderDoc } from "../../app/apply/rider/actions";
import { APPLY_TEXT, needsExpiry, type RiderDocKind } from "../../lib/public/rider-apply";
import { Banner } from "../ui/Feedback";
import { PhotoPick, pickedFile } from "../ui/PhotoPick";

/** Shrinks a phone photo to at most 1600 px JPEG so it fits the upload limit on mobile data. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("photo"))), "image/jpeg", 0.8),
  );
}

/** One document upload (T-126). The server checks the real bytes again. */
export function RiderDocUpload({
  lang,
  kind,
}: {
  readonly lang: "en" | "ur";
  readonly kind: RiderDocKind;
}) {
  const t = APPLY_TEXT[lang];
  const [state, action, pending] = useActionState<ApplyState, FormData>(uploadRiderDoc, {
    error: null,
  });
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState("");

  async function submit(form: FormData) {
    const f = pickedFile(form, "file");
    if (f) {
      form.set("file", f);
      setBusy(true);
      try {
        const small = await shrink(f);
        form.set(
          "file",
          new File([small], f.type.startsWith("image/") ? "photo.jpg" : f.name, {
            type: small.type || f.type,
          }),
        );
      } catch {
        /* send the original; the server decides */
      } finally {
        setBusy(false);
      }
    }
    action(form);
  }

  return (
    <form action={submit} className="rx-kyc__form" style={{ marginTop: 8 }}>
      {state.error ? <Banner tone="danger">{t.errors[state.error]}</Banner> : null}
      <input type="hidden" name="kind" value={kind} />
      <PhotoPick
        lang={lang}
        name="file"
        accept="image/jpeg,image/png,application/pdf"
        facing={kind === "selfie" ? "user" : "environment"}
        onPick={(f) => setChosen(f?.name ?? "")}
        primary={false}
      />
      {chosen ? <p className="rx-field__hint">✓ {chosen}</p> : null}
      {needsExpiry(kind) ? (
        <label className="rx-field__label">
          {t.expiry}
          <input name="expiry" type="date" className="rx-input rx-ltr" dir="ltr" required />
        </label>
      ) : null}
      <button type="submit" className="rx-btn rx-btn--secondary" disabled={pending || busy}>
        {pending || busy ? t.working : t.upload}
      </button>
    </form>
  );
}
