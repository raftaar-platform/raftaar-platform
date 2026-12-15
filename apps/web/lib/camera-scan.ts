/**
 * Camera scanning (T-170). Labels carry a Code 128 barcode (the tracking number) and a QR code
 * (a link to /track?awb=...). Both are turned into a checked tracking number here. Pure.
 */
import { isValidAwb } from "@raftaar/domain";

/** Tracking number from a scanned barcode or QR text, or null when it is not one of ours. */
export function awbFromScan(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let candidate = text;
  try {
    const u = new URL(text);
    candidate = u.searchParams.get("awb") ?? u.pathname.split("/").pop() ?? "";
  } catch {
    // not a link: plain barcode text
  }
  const m = /RE[A-Z]{2}[\s-]*\d[\d\s-]{8,}/i.exec(candidate);
  const awb = (m ? m[0] : candidate).replace(/[\s-]/g, "").toUpperCase();
  return isValidAwb(awb) ? awb : null;
}

/** Adds a scanned number as a new line unless it is already in the box. */
export function appendScan(text: string, awb: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.some((l) => l.toUpperCase() === awb)) return text;
  return [...lines, awb].join("\n");
}
