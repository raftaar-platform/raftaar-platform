import { isValidAwb } from "@raftaar/domain";

/** What a tracking box accepts: letters and digits only, upper case, at most 14 characters. */
export function normalizeAwbInput(raw: string): string {
  return raw
    .replace(/[^0-9a-z]/gi, "")
    .toUpperCase()
    .slice(0, 14);
}

export type AwbCheck =
  | { readonly ok: true; readonly awb: string }
  | { readonly ok: false; readonly reason: "empty" | "short" | "invalid" };

/** Friendly validation for the tracking box (format and check digit from the domain rules). */
export function checkAwb(raw: string): AwbCheck {
  const awb = normalizeAwbInput(raw);
  if (awb.length === 0) return { ok: false, reason: "empty" };
  if (awb.length < 14) return { ok: false, reason: "short" };
  return isValidAwb(awb) ? { ok: true, awb } : { ok: false, reason: "invalid" };
}

export const AWB_MESSAGES: Record<"empty" | "short" | "invalid", string> = {
  empty: "Enter your tracking number.",
  short: "Tracking numbers have 14 characters, like REPK0000000018.",
  invalid: "That number doesn't look right. Please check it and try again.",
};
