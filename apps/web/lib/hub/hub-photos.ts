import type { SupabaseClient } from "@supabase/supabase-js";

/** T-546: photos on hub incidents and stock counts (bucket hub-photos, folder per node). */
export type HubPhotoSubject = "incident" | "count";
export type HubPhotoError = "photo" | "too_many" | "not_staff" | "failed";

export interface HubPhoto {
  readonly id: number;
  readonly url: string;
}

export function hubPhotoError(m: string | null | undefined): HubPhotoError {
  const s = m ?? "";
  if (s.includes("TOO_MANY_PHOTOS")) return "too_many";
  if (s.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (s.includes("PHOTO_MISSING")) return "photo";
  return "failed";
}

interface PhotoRow {
  id: number;
  path: string;
  exception_id: number | null;
  count_id: string | null;
}

/**
 * Signed (10-minute) links for the photos of the given incidents or counts, keyed by subject id.
 * Storage policies decide what the caller may read; anything refused is simply left out.
 */
export async function hubPhotosFor(
  supabase: SupabaseClient,
  subject: HubPhotoSubject,
  ids: readonly (string | number)[],
): Promise<Record<string, HubPhoto[]>> {
  if (ids.length === 0) return {};
  const col = subject === "incident" ? "exception_id" : "count_id";
  const { data } = await supabase
    .from("hub_photos")
    .select("id, path, exception_id, count_id")
    .in(col, ids as (string | number)[])
    .order("created_at", { ascending: true })
    .limit(200);
  const rows = (data ?? []) as PhotoRow[];
  if (rows.length === 0) return {};
  const { data: signed } = await supabase.storage.from("hub-photos").createSignedUrls(
    rows.map((r) => r.path),
    600,
  );
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const out: Record<string, HubPhoto[]> = {};
  for (const r of rows) {
    const url = urls.get(r.path);
    const key = String(subject === "incident" ? r.exception_id : r.count_id);
    if (!url) continue;
    (out[key] ??= []).push({ id: r.id, url });
  }
  return out;
}

export const HUB_PHOTO_TEXT = {
  en: {
    add: "Add a photo",
    saving: "Saving photo…",
    saved: "Photo saved",
    photos: "Photos",
    max: "Up to 5 photos.",
    errors: {
      photo: "Could not read the photo. Take it again.",
      too_many: "This already has 5 photos.",
      not_staff: "Only staff of this hub can add photos.",
      failed: "Could not save the photo. Try again.",
    } as Record<HubPhotoError, string>,
  },
  ur: {
    add: "تصویر لگائیں",
    saving: "تصویر محفوظ ہو رہی ہے…",
    saved: "تصویر محفوظ ہو گئی",
    photos: "تصاویر",
    max: "زیادہ سے زیادہ 5 تصاویر۔",
    errors: {
      photo: "تصویر پڑھی نہیں جا سکی، دوبارہ کھینچیں۔",
      too_many: "اس پر پہلے ہی 5 تصاویر لگی ہیں۔",
      not_staff: "صرف اسی ہب کا عملہ تصویر لگا سکتا ہے۔",
      failed: "تصویر محفوظ نہیں ہو سکی، دوبارہ کوشش کریں۔",
    } as Record<HubPhotoError, string>,
  },
} as const;
