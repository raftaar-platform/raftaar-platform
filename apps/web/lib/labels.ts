/** Shipping label data (T-058). Pure: parses the request and the database rows. */
import { isValidAwb } from "@raftaar/domain";

export const MAX_LABELS = 200;

export interface LabelData {
  readonly awb: string;
  readonly service: string;
  readonly bookedAt: string;
  readonly sellerName: string;
  readonly sellerPhone: string | null;
  readonly originCity: string;
  readonly receiverName: string;
  readonly receiverPhone: string;
  readonly receiverAddress: string;
  readonly destinationCity: string;
  readonly weightGrams: number;
  readonly codMinor: number;
}

/** "?awb=A,B&awb=C" → unique valid AWBs in the order given, at most 200. */
export function parseAwbList(v: string | string[] | undefined): string[] {
  const raw = (Array.isArray(v) ? v : [v ?? ""]).flatMap((s) => s.split(/[\s,]+/));
  return [...new Set(raw.map((s) => s.trim().toUpperCase()).filter((s) => isValidAwb(s)))].slice(
    0,
    MAX_LABELS,
  );
}

const str = (x: unknown) => (typeof x === "string" ? x : "");
const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);

export function parseLabelRows(rows: unknown): LabelData[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: Record<string, unknown>) => ({
    awb: str(r.awb),
    service: str(r.service),
    bookedAt: str(r.booked_at),
    sellerName: str(r.seller_name),
    sellerPhone: str(r.seller_phone) || null,
    originCity: str(r.origin_city),
    receiverName: str(r.receiver_name),
    receiverPhone: str(r.receiver_phone),
    receiverAddress: str(r.receiver_address),
    destinationCity: str(r.destination_city),
    weightGrams: num(r.weight_grams),
    codMinor: num(r.cod_amount_minor),
  }));
}

/** +923001234567 → 0300 1234567 (how riders dial). */
export const localPhone = (e164: string) =>
  /^\+92(\d{3})(\d{7})$/.test(e164) ? e164.replace(/^\+92(\d{3})(\d{7})$/, "0$1 $2") : e164;

export const kg = (grams: number) => `${(Math.round(grams / 10) / 100).toFixed(2)} kg`;

export const SERVICE_LABEL: Readonly<Record<string, string>> = {
  intra_city: "SAME CITY",
  inter_city: "INTERCITY",
  partner: "PARTNER",
  on_demand: "ON DEMAND",
};

/** dd Mon yyyy in Pakistan time, stable across servers. */
export const labelDate = (iso: string) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Karachi",
      }).format(new Date(iso))
    : "";
