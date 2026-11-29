import type { ParcelState } from "@raftaar/domain";

export type Tone = "neutral" | "progress" | "active" | "success" | "warning" | "danger";

/** Customer-facing words and colour for every parcel state (English and Urdu). */
export const STATUS: Record<
  ParcelState,
  { readonly en: string; readonly ur: string; readonly tone: Tone }
> = {
  BOOKED: { en: "Booked", ur: "بک ہو گیا", tone: "neutral" },
  CONFIRMED: { en: "Pickup confirmed", ur: "پک اپ کنفرم", tone: "neutral" },
  PICKUP_FAILED: { en: "Pickup missed", ur: "پک اپ نہیں ہو سکا", tone: "warning" },
  PICKED: { en: "Picked up", ur: "اٹھا لیا گیا", tone: "progress" },
  IN_HUB: { en: "At hub", ur: "ہب پر", tone: "progress" },
  IN_TRANSIT: { en: "In sealed crate", ur: "سیل کریٹ میں روانہ", tone: "progress" },
  DEST_HUB: { en: "At your city's hub", ur: "آپ کے شہر کے ہب پر", tone: "progress" },
  OUT_FOR_DELIVERY: { en: "Out for delivery", ur: "ڈیلیوری کے لیے روانہ", tone: "active" },
  DELIVERED: { en: "Delivered", ur: "پہنچا دیا گیا", tone: "success" },
  ATTEMPT_FAILED: { en: "Retry tomorrow", ur: "کل دوبارہ کوشش", tone: "danger" },
  RTO_INITIATED: { en: "Returning to seller", ur: "سیلر کو واپس", tone: "warning" },
  RTO_DELIVERED: { en: "Returned to seller", ur: "سیلر کو واپس پہنچ گیا", tone: "neutral" },
  ON_HOLD: { en: "On hold", ur: "روکا گیا", tone: "warning" },
  LOST_DAMAGED: { en: "Lost or damaged", ur: "گم یا خراب", tone: "danger" },
  CANCELLED: { en: "Cancelled", ur: "منسوخ", tone: "neutral" },
};
