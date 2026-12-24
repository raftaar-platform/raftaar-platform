/** Crate and seal screen (T-131, FL-11). Pure helpers; the database checks everything again. */

export type CrateError =
  | "not_staff"
  | "not_found"
  | "awb_not_found"
  | "not_in_hub"
  | "already_crated"
  | "sealed"
  | "empty"
  | "seal"
  | "not_in_transit"
  | "failed";

export function crateError(message: string | null | undefined): CrateError {
  const m = message ?? "";
  if (m.includes("NOT_STAFF_AT_THIS_NODE")) return "not_staff";
  if (m.includes("CRATE_NOT_FOUND")) return "not_found";
  if (m.includes("AWB_NOT_FOUND")) return "awb_not_found";
  if (m.includes("PARCEL_NOT_IN_THIS_HUB")) return "not_in_hub";
  if (m.includes("PARCEL_ALREADY_IN_A_CRATE")) return "already_crated";
  if (m.includes("CRATE_ALREADY_SEALED") || m.includes("CRATE_SEALED")) return "sealed";
  if (m.includes("CRATE_EMPTY")) return "empty";
  if (m.includes("CRATE_NOT_IN_TRANSIT")) return "not_in_transit";
  return "failed";
}

/** Seal numbers as the database stores them: upper case, 4–30 of A–Z, 0–9 and "-". */
export function normalSeal(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9-]{4,30}$/.test(s) ? s : null;
}

export interface ReceiveSummary {
  readonly crate: string;
  readonly sealIntact: boolean;
  readonly expected: number;
  readonly received: number;
  readonly missing: readonly string[];
  readonly extra: readonly string[];
}

const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export function parseReceive(v: unknown): ReceiveSummary | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.crate !== "string") return null;
  return {
    crate: o.crate,
    sealIntact: o.seal_intact === true,
    expected: Number(o.expected) || 0,
    received: Number(o.received) || 0,
    missing: strs(o.missing),
    extra: strs(o.extra),
  };
}

/** True when the arrival needs a supervisor: broken seal, or missing or extra parcels. */
export function needsAttention(r: ReceiveSummary): boolean {
  return !r.sealIntact || r.missing.length > 0 || r.extra.length > 0;
}

export const CRATE_TEXT = {
  en: {
    title: "Crates and seals",
    back: "Back to hub",
    outgoing: "Outgoing crates",
    newCrate: "New crate to",
    create: "Open crate",
    none: "No open crates.",
    scanInto: (code: string) => `Scan parcels into ${code}`,
    add: "Add",
    parcels: (n: number) => `${n} parcels`,
    seal: "Seal number",
    sealBtn: "Seal crate",
    sealed: "Sealed",
    waitingBus: "Sealed, waiting for the bus",
    incoming: "Arriving crates",
    noIncoming: "No crates on the way.",
    receiveHint: "Type the seal number on the crate, then scan every parcel inside.",
    receiveBtn: "Receive crate",
    added: (awb: string) => `Added ${awb}`,
    result: (r: ReceiveSummary) => `${r.crate}: ${r.received} of ${r.expected} parcels received`,
    sealOk: "Seal matches",
    sealBad: "Seal does not match: reported to the supervisor",
    missing: "Missing",
    extra: "Not in this crate",
    errors: {
      not_staff: "You do not work at this hub",
      not_found: "Crate not found",
      awb_not_found: "No parcel with this tracking number",
      not_in_hub: "This parcel is not in this hub (receive it first)",
      already_crated: "This parcel is already in a crate",
      sealed: "This crate is already sealed",
      empty: "An empty crate cannot be sealed",
      seal: "Seal number: 4–30 letters, numbers or -",
      not_in_transit: "This crate has not left its hub yet",
      failed: "Could not save. Try again.",
    } as Record<CrateError, string>,
  },
  ur: {
    title: "کریٹ اور سیل",
    back: "ہب پر واپس",
    outgoing: "جانے والے کریٹ",
    newCrate: "نیا کریٹ برائے",
    create: "کریٹ کھولیں",
    none: "کوئی کھلا کریٹ نہیں۔",
    scanInto: (code: string) => `${code} میں پارسل اسکین کریں`,
    add: "شامل کریں",
    parcels: (n: number) => `${n} پارسل`,
    seal: "سیل نمبر",
    sealBtn: "کریٹ سیل کریں",
    sealed: "سیل شدہ",
    waitingBus: "سیل شدہ، بس کا انتظار",
    incoming: "آنے والے کریٹ",
    noIncoming: "راستے میں کوئی کریٹ نہیں۔",
    receiveHint: "کریٹ پر لکھا سیل نمبر لکھیں، پھر اندر کا ہر پارسل اسکین کریں۔",
    receiveBtn: "کریٹ وصول کریں",
    added: (awb: string) => `${awb} شامل ہو گیا`,
    result: (r: ReceiveSummary) => `${r.crate}: ${r.expected} میں سے ${r.received} پارسل وصول`,
    sealOk: "سیل درست ہے",
    sealBad: "سیل نہیں ملتا: سپروائزر کو رپورٹ ہو گیا",
    missing: "غائب",
    extra: "اس کریٹ کا نہیں",
    errors: {
      not_staff: "آپ اس ہب پر کام نہیں کرتے",
      not_found: "کریٹ نہیں ملا",
      awb_not_found: "اس ٹریکنگ نمبر کا پارسل نہیں ملا",
      not_in_hub: "یہ پارسل اس ہب میں نہیں (پہلے وصول کریں)",
      already_crated: "یہ پارسل پہلے سے کسی کریٹ میں ہے",
      sealed: "یہ کریٹ پہلے سے سیل ہے",
      empty: "خالی کریٹ سیل نہیں ہو سکتا",
      seal: "سیل نمبر: 4 سے 30 حروف، ہندسے یا -",
      not_in_transit: "یہ کریٹ ابھی اپنے ہب سے روانہ نہیں ہوا",
      failed: "محفوظ نہیں ہو سکا، دوبارہ کوشش کریں",
    } as Record<CrateError, string>,
  },
} as const;
