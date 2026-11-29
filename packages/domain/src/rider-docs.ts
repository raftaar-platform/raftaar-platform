/**
 * Rider documents per vehicle (FL-36, T-073). Mirrors private.required_rider_docs in
 * the database; a parity test fails if the two lists ever differ.
 */
import type { Vehicle } from "./dispatch.js";

export const RIDER_DOC_KINDS = [
  "cnic_front",
  "cnic_back",
  "selfie",
  "driving_licence",
  "vehicle_registration",
] as const;
export type RiderDocKind = (typeof RIDER_DOC_KINDS)[number];

export type RiderDocStatus = "PENDING" | "VERIFIED" | "REJECTED" | "EXPIRED" | "SUPERSEDED";

const BASE: readonly RiderDocKind[] = ["cnic_front", "cnic_back", "selfie"];
const MOTOR: readonly RiderDocKind[] = [...BASE, "driving_licence", "vehicle_registration"];

export const REQUIRED_RIDER_DOCS: Readonly<Record<Vehicle, readonly RiderDocKind[]>> = {
  on_foot: BASE,
  bicycle: BASE,
  public_transport: BASE,
  motorcycle: MOTOR,
  car: MOTOR,
  van: MOTOR,
};

/** Documents whose expiry date the rider must enter (CNIC and licence). */
export const EXPIRY_REQUIRED: ReadonlySet<RiderDocKind> = new Set([
  "cnic_front",
  "driving_licence",
]);

export interface RiderDoc {
  readonly kind: RiderDocKind;
  readonly status: RiderDocStatus;
  /** ISO date (YYYY-MM-DD): the last day the document is valid. */
  readonly expiresOn?: string;
}

export interface DocsCheck {
  readonly complete: boolean;
  readonly missing: readonly RiderDocKind[];
  readonly expired: readonly RiderDocKind[];
}

/** What the rider still needs before they can be activated. `today` is YYYY-MM-DD. */
export function checkRiderDocs(
  vehicle: Vehicle,
  docs: readonly RiderDoc[],
  today: string,
): DocsCheck {
  const missing: RiderDocKind[] = [];
  const expired: RiderDocKind[] = [];
  for (const kind of REQUIRED_RIDER_DOCS[vehicle]) {
    const verified = docs.filter((d) => d.kind === kind && d.status === "VERIFIED");
    if (verified.length === 0) missing.push(kind);
    else if (verified.every((d) => d.expiresOn !== undefined && d.expiresOn < today))
      expired.push(kind);
  }
  return { complete: missing.length === 0 && expired.length === 0, missing, expired };
}

/** Reminder bucket for a verified document: 30 or 7 days before expiry, else null. */
export function expiryReminder(expiresOn: string | undefined, today: string): 30 | 7 | null {
  if (!expiresOn) return null;
  const days = Math.round((Date.parse(expiresOn) - Date.parse(today)) / 86_400_000);
  if (days < 0 || days > 30) return null;
  return days <= 7 ? 7 : 30;
}
