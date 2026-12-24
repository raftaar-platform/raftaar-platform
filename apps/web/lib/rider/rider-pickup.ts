/** Rider seller-pickup run (T-063). The database checks every rule again; this shapes and words it. */
import { UUID } from "../shared/format";

export const PICKUP_FAIL_REASONS = [
  "seller_closed",
  "not_ready",
  "seller_unreachable",
  "address_wrong",
  "seller_refused",
  "other",
] as const;
export type PickupFailReason = (typeof PICKUP_FAIL_REASONS)[number];
export const isPickupFailReason = (v: unknown): v is PickupFailReason =>
  typeof v === "string" && (PICKUP_FAIL_REASONS as readonly string[]).includes(v);

export interface PickupParcel {
  readonly awb: string;
  readonly picked: boolean;
}

export interface Pickup {
  readonly id: string;
  readonly ref: string;
  readonly date: string;
  readonly slot: "morning" | "afternoon" | "evening";
  readonly seller: string;
  readonly address: string;
  readonly phone: string | null;
  readonly note: string | null;
  readonly parcels: readonly PickupParcel[];
}

const SLOTS = ["morning", "afternoon", "evening"] as const;

/** Turn rider_my_pickups() into typed rows; anything malformed is dropped, never guessed. */
export function parsePickups(v: unknown): Pickup[] {
  if (!Array.isArray(v)) return [];
  const out: Pickup[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const slot = SLOTS.find((s) => s === r.slot);
    if (typeof r.id !== "string" || !UUID.test(r.id) || !slot || typeof r.address !== "string")
      continue;
    const parcels = (Array.isArray(r.parcels) ? r.parcels : [])
      .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
      .filter((p) => typeof p.awb === "string")
      .map((p) => ({ awb: String(p.awb), picked: p.picked === true }));
    out.push({
      id: r.id,
      ref: String(r.ref ?? ""),
      date: String(r.date ?? ""),
      slot,
      seller: String(r.seller ?? ""),
      address: r.address,
      phone: typeof r.phone === "string" ? r.phone : null,
      note: typeof r.note === "string" ? r.note : null,
      parcels,
    });
  }
  return out;
}

export type PickupError =
  | "not_in_pickup"
  | "not_pickable"
  | "closed"
  | "not_yours"
  | "signature"
  | "signer"
  | "nothing_scanned"
  | "complete_instead"
  | "reason"
  | "failed";

export function pickupErrorFrom(message: string | null | undefined): PickupError {
  const m = message ?? "";
  if (m.includes("NOT_IN_THIS_PICKUP")) return "not_in_pickup";
  if (m.includes("NOT_PICKABLE")) return "not_pickable";
  if (m.includes("PICKUP_CLOSED")) return "closed";
  if (m.includes("NOT_FOUND")) return "not_yours";
  if (m.includes("SIGNATURE_REQUIRED")) return "signature";
  if (m.includes("SIGNER_NAME_REQUIRED")) return "signer";
  if (m.includes("NOTHING_SCANNED")) return "nothing_scanned";
  if (m.includes("ALREADY_SCANNED_COMPLETE_INSTEAD")) return "complete_instead";
  if (m.includes("REASON_REQUIRED")) return "reason";
  return "failed";
}

/** A tracking number typed or scanned: trimmed and upper case (the database checks it exists). */
export function cleanScan(v: unknown): string | null {
  const s = String(v ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9]{8,20}$/.test(s) ? s : null;
}

export const PICKUP_TEXT = {
  en: {
    title: "Pickups",
    none: "No pickups for you today.",
    slots: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" },
    call: "Call",
    map: "Map",
    scanned: (n: number, of: number) => `${n} of ${of} scanned`,
    scanLabel: "Scan or type tracking number",
    scan: "Add",
    signTitle: "Seller signature",
    signHint: "Ask the seller to sign with a finger, then write their name.",
    clear: "Clear",
    signer: "Seller's name",
    complete: "Finish pickup",
    notAllWarning: "Parcels not scanned will be marked as not handed over.",
    cantPick: "Could not collect anything",
    reasonLabel: "Why?",
    reasons: {
      seller_closed: "Shop closed",
      not_ready: "Parcels not ready",
      seller_unreachable: "Seller not answering",
      address_wrong: "Wrong address",
      seller_refused: "Seller refused",
      other: "Other",
    },
    saveFailed: "Save",
    working: "Saving…",
    done: "Pickup finished.",
    failedSaved: "Saved. The seller can ask again.",
    savedOffline: "No signal: saved on the phone, will send itself.",
    needOnline: "The signature needs internet. Move to signal and try again.",
    errors: {
      not_in_pickup: "This parcel is not in this pickup",
      not_pickable: "This parcel cannot be picked up now",
      closed: "This pickup is already closed",
      not_yours: "This pickup is not yours any more",
      signature: "The seller must sign first",
      signer: "Write the seller's name",
      nothing_scanned: "Scan at least one parcel, or use 'Could not collect anything'",
      complete_instead: "Parcels are already scanned: finish the pickup instead",
      reason: "Choose a reason",
      failed: "Could not save. Try again.",
    },
  },
  ur: {
    title: "پک اپ",
    none: "آج آپ کا کوئی پک اپ نہیں۔",
    slots: { morning: "صبح", afternoon: "دوپہر", evening: "شام" },
    call: "کال",
    map: "نقشہ",
    scanned: (n: number, of: number) => `${of} میں سے ${n} اسکین`,
    scanLabel: "ٹریکنگ نمبر اسکین کریں یا لکھیں",
    scan: "شامل کریں",
    signTitle: "سیلر کے دستخط",
    signHint: "سیلر سے انگلی سے دستخط کروائیں، پھر ان کا نام لکھیں۔",
    clear: "صاف کریں",
    signer: "سیلر کا نام",
    complete: "پک اپ مکمل کریں",
    notAllWarning: 'جو پارسل اسکین نہیں ہوئے وہ "نہیں ملے" درج ہوں گے۔',
    cantPick: "کچھ بھی نہیں ملا",
    reasonLabel: "وجہ؟",
    reasons: {
      seller_closed: "دکان بند",
      not_ready: "پارسل تیار نہیں",
      seller_unreachable: "سیلر فون نہیں اٹھا رہا",
      address_wrong: "غلط پتہ",
      seller_refused: "سیلر نے انکار کیا",
      other: "کوئی اور",
    },
    saveFailed: "محفوظ کریں",
    working: "محفوظ ہو رہا ہے…",
    done: "پک اپ مکمل ہو گیا۔",
    failedSaved: "محفوظ ہو گیا۔ سیلر دوبارہ پک اپ مانگ سکتا ہے۔",
    savedOffline: "سگنل نہیں: فون میں محفوظ ہے، خود بھیج دیا جائے گا۔",
    needOnline: "دستخط کے لیے انٹرنیٹ چاہیے۔ سگنل والی جگہ جا کر دوبارہ کوشش کریں۔",
    errors: {
      not_in_pickup: "یہ پارسل اس پک اپ میں نہیں",
      not_pickable: "یہ پارسل ابھی نہیں اٹھایا جا سکتا",
      closed: "یہ پک اپ پہلے ہی بند ہے",
      not_yours: "یہ پک اپ اب آپ کا نہیں",
      signature: "پہلے سیلر کے دستخط لیں",
      signer: "سیلر کا نام لکھیں",
      nothing_scanned: 'کم از کم ایک پارسل اسکین کریں، یا "کچھ بھی نہیں ملا" چنیں',
      complete_instead: "پارسل اسکین ہو چکے ہیں: پک اپ مکمل کریں",
      reason: "وجہ چنیں",
      failed: "محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔",
    },
  },
} as const;
