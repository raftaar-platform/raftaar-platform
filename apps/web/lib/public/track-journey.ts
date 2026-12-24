/**
 * Customer-facing journey for /track (T-511): five plain stages, where the parcel is now,
 * and what happens next. Pure; the parcel states themselves are in packages/domain.
 */
import type { ParcelState } from "@raftaar/domain";

export const STAGES = [
  { en: "Booked", ur: "بک" },
  { en: "Picked up", ur: "اٹھایا" },
  { en: "On the way", ur: "راستے میں" },
  { en: "Out for delivery", ur: "ڈیلیوری پر" },
  { en: "Delivered", ur: "پہنچ گیا" },
] as const;

const STAGE_OF: Record<ParcelState, number> = {
  BOOKED: 0,
  CONFIRMED: 0,
  PICKUP_FAILED: 0,
  PICKED: 1,
  IN_HUB: 2,
  IN_TRANSIT: 2,
  DEST_HUB: 2,
  ON_HOLD: 2,
  OUT_FOR_DELIVERY: 3,
  ATTEMPT_FAILED: 3,
  DELIVERED: 4,
  RTO_INITIATED: 2,
  RTO_DELIVERED: 4,
  LOST_DAMAGED: 2,
  CANCELLED: 0,
};

/** Index of the current stage (0–4). */
export const stageOf = (s: ParcelState): number => STAGE_OF[s] ?? 0;

/** States where the normal journey stopped; the stepper is shown muted. */
export const offRoute = (s: ParcelState): boolean =>
  s === "CANCELLED" || s === "RTO_INITIATED" || s === "RTO_DELIVERED" || s === "LOST_DAMAGED";

const NEXT: Record<ParcelState, { en: string; ur: string }> = {
  BOOKED: {
    en: "A rider will collect it from the seller soon.",
    ur: "رائیڈر جلد سیلر سے اٹھائے گا۔",
  },
  CONFIRMED: { en: "Pickup is arranged with the seller.", ur: "سیلر سے پک اپ طے ہو گیا ہے۔" },
  PICKUP_FAILED: {
    en: "We will try the pickup again on the next round.",
    ur: "اگلے چکر میں دوبارہ پک اپ کی کوشش ہو گی۔",
  },
  PICKED: {
    en: "It goes to our hub next for sorting.",
    ur: "اب یہ چھانٹی کے لیے ہمارے ہب جائے گا۔",
  },
  IN_HUB: { en: "It is being sorted for your city.", ur: "آپ کے شہر کے لیے چھانٹی ہو رہی ہے۔" },
  IN_TRANSIT: {
    en: "It travels in a sealed crate to your city's hub.",
    ur: "سیل کریٹ میں آپ کے شہر کے ہب جا رہا ہے۔",
  },
  DEST_HUB: {
    en: "A rider will bring it to you, usually the same or next day.",
    ur: "رائیڈر عام طور پر اسی دن یا اگلے دن لائے گا۔",
  },
  OUT_FOR_DELIVERY: {
    en: "Keep your phone close; the rider is on the way today.",
    ur: "فون پاس رکھیں؛ رائیڈر آج راستے میں ہے۔",
  },
  DELIVERED: {
    en: "Delivered. Thank you for choosing Raftaar.",
    ur: "پہنچا دیا گیا۔ رفتار چننے کا شکریہ۔",
  },
  ATTEMPT_FAILED: {
    en: "We could not reach you; the rider will try again tomorrow.",
    ur: "آپ سے رابطہ نہیں ہو سکا؛ رائیڈر کل دوبارہ آئے گا۔",
  },
  RTO_INITIATED: { en: "It is going back to the seller.", ur: "یہ سیلر کو واپس جا رہا ہے۔" },
  RTO_DELIVERED: { en: "It has been returned to the seller.", ur: "یہ سیلر کو واپس پہنچ گیا ہے۔" },
  ON_HOLD: {
    en: "It is on hold while we check something; we will update you.",
    ur: "کسی جانچ کے لیے روکا گیا ہے؛ ہم آپ کو بتائیں گے۔",
  },
  LOST_DAMAGED: {
    en: "We are investigating and will contact the seller.",
    ur: "ہم تحقیق کر رہے ہیں اور سیلر سے رابطہ کریں گے۔",
  },
  CANCELLED: { en: "This booking was cancelled.", ur: "یہ بکنگ منسوخ ہو گئی۔" },
};

export const nextStep = (s: ParcelState, lang: "en" | "ur"): string => NEXT[s]?.[lang] ?? "";
