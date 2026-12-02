/** Edit / cancel a booking (T-057). Pure helpers; the database enforces every rule. */
import { PARCEL_STATES, type ParcelState } from "@raftaar/domain";

export interface ParcelDetails {
  readonly name: string;
  readonly phone: string;
  readonly email: string | null;
  readonly address: string;
  readonly city: string;
  readonly weightG: number;
  readonly codMinor: number;
  readonly declaredMinor: number;
  readonly totalMinor: number | null;
}

export interface SavedVersion {
  readonly no: number;
  readonly savedAt: string;
  readonly details: ParcelDetails;
}

export interface ParcelHistory {
  readonly awb: string;
  readonly state: ParcelState;
  readonly version: number;
  readonly editable: boolean;
  readonly cancellable: boolean;
  readonly current: ParcelDetails;
  readonly versions: readonly SavedVersion[];
}

export type EditError =
  | "stale"
  | "locked"
  | "cod_limit"
  | "phone"
  | "email"
  | "name"
  | "address"
  | "city"
  | "weight"
  | "amount"
  | "reason"
  | "not_found"
  | "failed";

const num = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function parseDetails(raw: unknown): ParcelDetails | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const w = num(r.weight_g);
  if (!str(r.name) || !str(r.city) || w === null) return null;
  return {
    name: str(r.name),
    phone: str(r.phone),
    email: str(r.email) || null,
    address: str(r.address),
    city: str(r.city),
    weightG: w,
    codMinor: num(r.cod_minor) ?? 0,
    declaredMinor: num(r.declared_minor) ?? 0,
    totalMinor: num(r.total_minor),
  };
}

export function parseHistory(raw: unknown): ParcelHistory | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const state = (PARCEL_STATES as readonly unknown[]).includes(r.state)
    ? (r.state as ParcelState)
    : null;
  const current = parseDetails(r.current);
  const version = num(r.version);
  if (!state || !current || version === null || !str(r.awb)) return null;
  const versions = (Array.isArray(r.versions) ? r.versions : []).flatMap((v): SavedVersion[] => {
    const o = (v ?? {}) as Record<string, unknown>;
    const d = parseDetails(o.details);
    const no = num(o.no);
    return d && no !== null ? [{ no, savedAt: str(o.saved_at), details: d }] : [];
  });
  return {
    awb: str(r.awb),
    state,
    version,
    editable: r.editable === true,
    cancellable: r.cancellable === true,
    current,
    versions,
  };
}

export function editErrorFrom(message: string | null | undefined): EditError {
  const m = message ?? "";
  if (m.startsWith("CHANGED_BY_SOMEONE_ELSE")) return "stale";
  if (m.startsWith("NOT_EDITABLE") || m.startsWith("NOT_CANCELLABLE")) return "locked";
  if (m.startsWith("COD_OVER_LIMIT")) return "cod_limit";
  if (m.startsWith("PHONE_INVALID")) return "phone";
  if (m.startsWith("EMAIL_INVALID")) return "email";
  if (m.startsWith("NAME_LENGTH")) return "name";
  if (m.startsWith("ADDRESS_LENGTH")) return "address";
  if (m.startsWith("UNKNOWN_CITY") || m.startsWith("INTERNATIONAL")) return "city";
  if (m.startsWith("WEIGHT_OUT_OF_RANGE")) return "weight";
  if (m.startsWith("AMOUNT_NEGATIVE")) return "amount";
  if (m.startsWith("REASON_REQUIRED")) return "reason";
  if (m.startsWith("NOT_FOUND") || m.startsWith("VERSION_NOT_FOUND")) return "not_found";
  return "failed";
}

/** 1250 g -> "1.25" for the kg field. */
export const gramsToKg = (g: number): string => String(Math.round(g) / 1000);

/** +923001234567 -> 03001234567 for the phone field. */
export const localPhone = (p: string): string => (p.startsWith("+92") ? `0${p.slice(3)}` : p);

/** Which fields differ between two versions (to show what a restore would change). */
export function changedFields(a: ParcelDetails, b: ParcelDetails): (keyof ParcelDetails)[] {
  const keys: (keyof ParcelDetails)[] = [
    "name",
    "phone",
    "email",
    "address",
    "city",
    "weightG",
    "codMinor",
    "declaredMinor",
  ];
  return keys.filter((k) => a[k] !== b[k]);
}

export const canChangeFromList = (state: ParcelState): boolean =>
  state === "BOOKED" || state === "CONFIRMED" || state === "PICKUP_FAILED";
