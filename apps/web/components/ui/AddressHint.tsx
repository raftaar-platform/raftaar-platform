"use client";

import { addressGaps, type AddressGap } from "@raftaar/domain";

const TEXT: Record<"en" | "ur", { lead: string; gap: Record<AddressGap, string> }> = {
  en: {
    lead: "To reach the door first time, add:",
    gap: {
      number: "house or shop number",
      street: "street, block or sector",
      landmark: "a landmark (near …)",
    },
  },
  ur: {
    lead: "پہلی بار میں دروازے تک پہنچنے کے لیے یہ لکھیں:",
    gap: {
      number: "مکان یا دکان نمبر",
      street: "گلی، بلاک یا سیکٹر",
      landmark: "کوئی نشانی (نزد …)",
    },
  },
};

/**
 * T-533: under an address box, says what a rider will need (number, street, landmark). Shown
 * only once the person has typed something; never blocks the booking.
 */
export function AddressHint({
  value,
  lang,
}: {
  readonly value: string;
  readonly lang: "en" | "ur";
}) {
  if (value.trim().length < 6) return null;
  const gaps = addressGaps(value);
  if (gaps.length === 0) return null;
  const t = TEXT[lang];
  return (
    <span className="rx-field__hint rx-addr-hint" role="status">
      {t.lead} {gaps.map((g) => t.gap[g]).join(lang === "ur" ? "، " : ", ")}
    </span>
  );
}
