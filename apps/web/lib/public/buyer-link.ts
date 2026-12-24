/** Buyer confirmation link (T-056). Pure helpers; the database enforces every rule. */

export const BUYER_TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
export const PIN_MAX_ACCURACY_M = 200;

export const CANCEL_REASONS = ["not_ordered", "changed_mind", "wrong_details", "other"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export type BuyerStage = "booked" | "on_the_way" | "delivered" | "cancelled" | "closed";

export interface BuyerView {
  readonly awb: string;
  readonly shop: string;
  readonly name: string;
  readonly address: string;
  readonly city: string;
  readonly codMinor: number;
  readonly currency: string;
  readonly stage: BuyerStage;
  readonly confirmed: boolean;
  readonly pin: boolean;
  readonly landmark: string | null;
  readonly canChange: boolean;
  readonly canCancel: boolean;
  /** T-138: code to give at the counter while the parcel waits there for collection. */
  readonly collectionCode: string | null;
  readonly collectAt: string | null;
}

export type LinkError =
  "invalid" | "expired" | "too_late" | "pin" | "pin_accuracy" | "landmark" | "other";

const STAGES: readonly BuyerStage[] = ["booked", "on_the_way", "delivered", "cancelled", "closed"];

export const isBuyerToken = (t: unknown): t is string =>
  typeof t === "string" && BUYER_TOKEN_RE.test(t);
export const isCancelReason = (r: unknown): r is CancelReason =>
  typeof r === "string" && (CANCEL_REASONS as readonly string[]).includes(r);

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Reads the database answer defensively; returns null if it is not a usable view. */
export function parseView(raw: unknown): BuyerView | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const stage = STAGES.find((s) => s === r.stage);
  const cod = Number(r.cod_minor);
  if (!stage || !str(r.awb) || !Number.isFinite(cod) || cod < 0) return null;
  return {
    awb: str(r.awb),
    shop: str(r.shop),
    name: str(r.name),
    address: str(r.address),
    city: str(r.city),
    codMinor: cod,
    currency: str(r.currency) || "PKR",
    stage,
    confirmed: r.confirmed === true,
    pin: r.pin === true,
    landmark: typeof r.landmark === "string" && r.landmark ? r.landmark : null,
    canChange: r.can_change === true,
    canCancel: r.can_cancel === true,
    collectionCode:
      typeof r.collection_code === "string" && /^[0-9]{6}$/.test(r.collection_code)
        ? r.collection_code
        : null,
    collectAt: typeof r.collect_at === "string" && r.collect_at ? r.collect_at : null,
  };
}

export function linkErrorFrom(message: string | undefined | null): LinkError {
  const code = (message ?? "").split(":")[0]?.trim() ?? "";
  switch (code) {
    case "LINK_INVALID":
      return "invalid";
    case "LINK_EXPIRED":
      return "expired";
    case "TOO_LATE":
    case "TOO_MANY_CHANGES":
      return "too_late";
    case "PIN_INVALID":
      return "pin";
    case "PIN_NOT_ACCURATE":
      return "pin_accuracy";
    case "LANDMARK_LENGTH":
      return "landmark";
    default:
      return "other";
  }
}

export interface Pin {
  readonly lat: number;
  readonly lng: number;
  readonly accuracy: number;
}

/** Same limits as the database: valid coordinates, accuracy above 0 and at most 200 m. */
export const pinOk = (p: Pin | null): p is Pin =>
  p !== null &&
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180 &&
  p.accuracy > 0 &&
  p.accuracy <= PIN_MAX_ACCURACY_M;

export const cleanLandmark = (s: string): string | null => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length >= 2 ? t.slice(0, 200) : null;
};

export const rupees = (minor: number): string =>
  `Rs ${Math.round(minor / 100).toLocaleString("en-PK")}`;
