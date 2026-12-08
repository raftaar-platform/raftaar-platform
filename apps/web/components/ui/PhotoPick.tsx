"use client";

/**
 * Two ways to add a photo (founder, 8 Dec): open the camera now, or pick a saved photo / file.
 * Phones ignore `capture` when other file types are allowed, so the camera button accepts
 * images only and the second button accepts everything the form allows.
 */
const TEXT = {
  en: { camera: "Take photo", pick: "From gallery / files" },
  ur: { camera: "تصویر کھینچیں", pick: "گیلری / فائل سے" },
} as const;

export function PhotoPick({
  lang,
  name,
  accept,
  facing = "environment",
  onPick,
  primary = true,
}: {
  readonly lang: "en" | "ur";
  /** Form field names: `${name}_camera` and `${name}_pick` (the server takes whichever has a file). */
  readonly name?: string;
  readonly accept: string;
  readonly facing?: "user" | "environment";
  readonly onPick?: (f: File | undefined) => void;
  readonly primary?: boolean;
}) {
  const t = TEXT[lang];
  const change = (e: React.ChangeEvent<HTMLInputElement>) => onPick?.(e.target.files?.[0]);
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <label className={`rx-btn ${primary ? "rx-btn--primary" : "rx-btn--secondary"}`}>
        📷 {t.camera}
        <input
          type="file"
          name={name ? `${name}_camera` : undefined}
          accept="image/*"
          capture={facing}
          className="rx-sr-only"
          onChange={change}
        />
      </label>
      <label className="rx-btn rx-btn--secondary">
        🖼️ {t.pick}
        <input
          type="file"
          name={name ? `${name}_pick` : undefined}
          accept={accept}
          className="rx-sr-only"
          onChange={change}
        />
      </label>
    </div>
  );
}

/** Server side: the file from whichever of the two buttons was used. */
export function pickedFile(form: FormData, name: string): File | null {
  for (const k of [`${name}_camera`, `${name}_pick`, name]) {
    const f = form.get(k);
    if (f instanceof File && f.size > 0) return f;
  }
  return null;
}
