/**
 * Checks that an uploaded CNIC file is a real photo of a card before it is stored (T-100).
 * Pure: reads only the first bytes of the file.
 *
 * - The bytes must really be a JPEG or PNG (a renamed PDF or document is refused).
 * - The picture must be large enough to read (short side at least 500 px).
 * - Its shape must be close to a card: a CNIC is 85.6 × 54 mm (1.59 : 1). We accept 1.25 to
 *   1.95 so a cropped card or a phone photo of the card both pass, while screenshots,
 *   portraits and square images do not.
 *
 * This is a first filter. The admin still compares the photo with the CNIC number in review.
 */

export type CnicPhotoResult =
  | {
      readonly ok: true;
      readonly type: "image/jpeg" | "image/png";
      readonly width: number;
      readonly height: number;
    }
  | { readonly ok: false; readonly reason: "not_image" | "too_small" | "wrong_shape" };

export const CNIC_MIN_SHORT_SIDE = 500;
export const CNIC_RATIO_MIN = 1.25;
export const CNIC_RATIO_MAX = 1.95;

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || !sig.every((v, i) => b[i] === v)) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: v.getUint32(16), height: v.getUint32(20) };
}

/** Walks JPEG segments to the first start-of-frame marker. */
function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = v.getUint16(i + 2);
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { height: v.getUint16(i + 5), width: v.getUint16(i + 7) };
    i += 2 + len;
  }
  return null;
}

/**
 * EXIF orientation is ignored on purpose: the ratio test uses long side / short side, so a
 * card photographed sideways still passes.
 */
export function checkCnicPhoto(bytes: Uint8Array): CnicPhotoResult {
  const png = pngSize(bytes);
  const jpg = png ? null : jpegSize(bytes);
  const size = png ?? jpg;
  if (!size || size.width === 0 || size.height === 0) return { ok: false, reason: "not_image" };
  const short = Math.min(size.width, size.height);
  const long = Math.max(size.width, size.height);
  if (short < CNIC_MIN_SHORT_SIDE) return { ok: false, reason: "too_small" };
  const ratio = long / short;
  if (ratio < CNIC_RATIO_MIN || ratio > CNIC_RATIO_MAX) return { ok: false, reason: "wrong_shape" };
  return { ok: true, type: png ? "image/png" : "image/jpeg", ...size };
}
