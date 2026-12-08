/** Rider run and delivery (T-112). Pure helpers, tested. */
export const FAIL_REASONS = [
  "buyer_unreachable",
  "buyer_refused",
  "address_not_found",
  "buyer_rescheduled",
  "cash_not_ready",
  "other",
] as const;
export type FailReason = (typeof FAIL_REASONS)[number];
export const isFailReason = (v: unknown): v is FailReason =>
  (FAIL_REASONS as readonly unknown[]).includes(v);

export interface RunParcel {
  readonly awb: string;
  readonly parcelId: string;
  readonly name: string;
  readonly phone: string;
  readonly address: string;
  readonly city: string;
  readonly codMinor: number;
  readonly attempt: number;
  readonly hasEmail: boolean;
  readonly hubCallOk: boolean;
}

export function parseRun(v: unknown): RunParcel[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((r: Record<string, unknown>) =>
    typeof r.awb === "string" && typeof r.parcel === "string"
      ? [
          {
            awb: r.awb,
            parcelId: r.parcel,
            name: String(r.name ?? ""),
            phone: String(r.phone ?? ""),
            address: String(r.address ?? ""),
            city: String(r.city ?? ""),
            codMinor: Number(r.cod_minor) || 0,
            attempt: Number(r.attempt) || 0,
            hasEmail: r.has_email === true,
            hubCallOk: r.hub_call_ok === true,
          },
        ]
      : [],
  );
}

/** JPEG or PNG by their first bytes; anything else is refused before upload. */
export function imageType(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "image/png";
  return null;
}

/** GPS good enough for proof (same limit as the database and the domain rule). */
export const gpsOk = (g: { lat: number; lng: number; accuracy: number } | null) =>
  g !== null &&
  Math.abs(g.lat) <= 90 &&
  Math.abs(g.lng) <= 180 &&
  g.accuracy > 0 &&
  g.accuracy <= 100;

/** Google Maps search link for the address (opens the maps app on phones). */
export const mapsLink = (address: string, city: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, ${city}, Pakistan`)}`;

export type DeliverError =
  | "photo"
  | "gps"
  | "otp_wrong"
  | "otp_expired"
  | "otp_locked"
  | "no_email"
  | "too_many_codes"
  | "hub_call"
  | "not_yours"
  | "retry_date"
  | "failed";

export function deliverErrorFrom(message: string): DeliverError {
  const map: [string, DeliverError][] = [
    ["PHOTO_REQUIRED", "photo"],
    ["GPS_REQUIRED", "gps"],
    ["OTP_WRONG", "otp_wrong"],
    ["OTP_EXPIRED", "otp_expired"],
    ["OTP_LOCKED", "otp_locked"],
    ["NO_BUYER_EMAIL", "no_email"],
    ["TOO_MANY_CODES", "too_many_codes"],
    ["HUB_CALL_REQUIRED", "hub_call"],
    ["NOT_YOUR_PARCEL", "not_yours"],
    ["NOT_OUT_FOR_DELIVERY", "not_yours"],
    ["RETRY_DATE_REQUIRED", "retry_date"],
  ];
  return map.find(([k]) => message.includes(k))?.[1] ?? "failed";
}

/** Pakistan calendar date (YYYY-MM-DD) of an instant. */
export function pkDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(at);
}

/** Days a buyer may ask for when rescheduling (T-065): tomorrow to 7 days ahead, Pakistan time. */
export function retryDates(now: Date): string[] {
  const base = Date.parse(`${pkDate(now)}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, i) =>
    new Date(base + (i + 1) * 86_400_000).toISOString().slice(0, 10),
  );
}

export const isRetryDate = (v: unknown, now: Date): v is string =>
  typeof v === "string" && retryDates(now).includes(v);
